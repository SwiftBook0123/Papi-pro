//! Credentialed LlamiAPI and JSON.pe adapters. API requests can only be for vehicle data.
use crate::policy::{Outcome, Source};
use reqwest::{
    blocking::Client,
    header::{ACCEPT, AUTHORIZATION, HeaderValue, RETRY_AFTER},
};
use serde_json::{Value, json};
use std::{
    io::Read,
    time::{Duration, SystemTime},
};

const MAX_REPLY: u64 = 128 * 1024;
const BACKOFF: u64 = 120;

pub fn client() -> Result<Client, reqwest::Error> {
    Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(15))
        .pool_idle_timeout(Duration::from_secs(60))
        .user_agent(concat!("JOSH-SOAT/", env!("CARGO_PKG_VERSION")))
        .build()
}

fn retry_seconds(value: Option<&str>, now: SystemTime) -> u64 {
    let wait = value
        .and_then(|v| {
            v.parse().ok().or_else(|| {
                let end = httpdate::parse_http_date(v).ok()?;
                let duration = end.duration_since(now).unwrap_or_default();
                Some(duration.as_secs() + u64::from(duration.subsec_nanos() > 0))
            })
        })
        .unwrap_or(BACKOFF);
    // A delay longer than a year is already beyond the session. Bound arithmetic.
    wait.clamp(2, 31_536_000)
}

pub fn valid_plate(plate: &str) -> bool {
    plate.len() == 6
        && plate
            .bytes()
            .all(|x| x.is_ascii_digit() || x.is_ascii_uppercase())
        && plate.bytes().any(|x| x.is_ascii_digit())
}
fn valid(plate: &str, auth: &str) -> bool {
    valid_plate(plate)
        && auth
            .strip_prefix("Bearer ")
            .is_some_and(crate::settings::valid_key)
}

fn normalize(s: Source, plate: &str, value: Value) -> Result<Value, Outcome> {
    if matches!(s, Source::LlamiVehicle | Source::LlamiSoat) {
        return llami(s, plate, &value);
    }
    if value.get("success") == Some(&Value::Bool(false)) {
        return Err(Outcome::Empty);
    }
    let record = value.get("data").unwrap_or(&value);
    let row = match record.as_array().map(Vec::as_slice) {
        Some([]) => return Err(Outcome::Empty),
        Some([one]) => one,
        Some(_) => return Err(Outcome::Partial),
        None => record,
    };
    let source = row.as_object().ok_or(Outcome::Partial)?;
    let pick = |keys: &[&str]| -> String {
        keys.iter()
            .find_map(|k| match source.get(*k)? {
                Value::String(s)
                    if s.len() <= 100
                        && !s.trim().is_empty()
                        && !s.chars().any(char::is_control) =>
                {
                    Some(s.trim().to_owned())
                }
                Value::Number(n) => Some(n.to_string()),
                _ => None,
            })
            .unwrap_or_default()
    };
    let matches = pick(&["placa", "plate", "numero_placa"])
        .replace(['-', ' '], "")
        .to_ascii_uppercase();
    if matches != plate {
        return Err(Outcome::Partial);
    }
    // The response is projected to an allowlist. Never forward arbitrary provider fields.
    match s {
        Source::ApiVehicle => {
            check_serial(&row["serie"], &row["vin"])?;
            let marca = pick(&["marca", "brand"]);
            let modelo = pick(&["modelo", "model"]);
            let serie = pick(&["serie", "numero_serie", "vin", "chasisSerial"]);
            if marca.is_empty() && modelo.is_empty() && serie.is_empty() {
                return Err(Outcome::Partial);
            }
            Ok(
                json!({"placa":plate,"marca":marca,"modelo":modelo,"serie":serie,"color":pick(&["color"]),"sede":pick(&["sede"]),"situacion":pick(&["situacion"]),"anio":pick(&["anio_modelo","anio","año","year"])}),
            )
        }
        Source::ApiSoat => {
            let estado = pick(&["estado", "estado_soat"]).to_uppercase();
            let fin = pick(&[
                "fecha_fin",
                "fechaFin",
                "fin_vigencia",
                "fecha_vencimiento",
                "fechaVencimiento",
                "vencimiento",
            ]);
            if !matches!(estado.as_str(), "VIGENTE" | "VENCIDO") || fin.is_empty() {
                return Err(Outcome::Partial);
            }
            Ok(
                json!({"placa":plate,"estado":estado,"fecha_fin":fin,"uso":pick(&["uso"]),"clase":pick(&["clase"]),"fecha_inicio":pick(&["fecha_inicio"]),"asientos":pick(&["asientos"]),"serie":pick(&["serie"]),"compania":pick(&["compania","nombre_compania"])}),
            )
        }
        _ => Err(Outcome::Failed),
    }
}
// The provider's authenticated envelope may contain names, previous plates and other people.
// Extract technical fields only. Require explicit agreement with the original plate.
fn same_plate(v: &Value, plate: &str) -> bool {
    v.as_str()
        .is_some_and(|v| v.replace([' ', '-'], "").eq_ignore_ascii_case(plate))
}
fn check_serial(series: &Value, vin: &Value) -> Result<(), Outcome> {
    let normalized = |v: &Value| {
        v.as_str()
            .unwrap_or("")
            .replace(['-', ' '], "")
            .to_ascii_uppercase()
    };
    let a = normalized(series);
    let b = normalized(vin);
    if !a.is_empty() && !b.is_empty() && a != b {
        Err(Outcome::Partial)
    } else {
        Ok(())
    }
}
fn date_key(s: &str) -> Option<u32> {
    let mut f = s.split('/');
    let d = f.next()?.parse::<u32>().ok()?;
    let m = f.next()?.parse::<u32>().ok()?;
    let y = f.next()?.parse::<u32>().ok()?;
    if f.next().is_some() || !(1900..=2100).contains(&y) {
        return None;
    }
    let len = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if y % 4 == 0 && (y % 100 != 0 || y % 400 == 0) => 29,
        2 => 28,
        _ => return None,
    };
    (d > 0 && d <= len).then_some(y * 10000 + m * 100 + d)
}
fn llami(s: Source, plate: &str, v: &Value) -> Result<Value, Outcome> {
    if v["success"] != true
        || !same_plate(&v["placa"], plate)
        || (!v["parametro"].is_null() && !same_plate(&v["parametro"], plate))
    {
        return Err(Outcome::Partial);
    }
    match s {
        Source::LlamiVehicle if v["fuente"] == "placas" => {
            let car = &v["data"]["placas"];
            let registration = &car["matricula"];
            let spec = &car["especificaciones"];
            if !same_plate(&registration["actual"], plate)
                || (!registration["vigente"].is_null()
                    && !same_plate(&registration["vigente"], plate))
            {
                return Err(Outcome::Partial);
            }
            check_serial(&spec["numero_serie"], &spec["chasis_vin"])?;
            normalize(
                Source::ApiVehicle,
                plate,
                json!({
                    "placa":plate,"marca":spec["fabricante"],"modelo":spec["version"],
                    "serie":spec["numero_serie"],"vin":spec["chasis_vin"],"color":spec["tono"],
                    "anio":spec["anio_fabricacion_modelo"],"situacion":registration["situacion"],
                    "sede":car["inscripcion"]["oficina_zonal"]
                }),
            )
        }
        Source::LlamiSoat if v["fuente"] == "soat" => {
            let soat = &v["data"]["soat"];
            if soat["success"] != true {
                return Err(Outcome::Partial);
            }
            let history = soat["data"].as_array().ok_or(Outcome::Partial)?;
            if history.is_empty() {
                return Err(Outcome::Empty);
            }
            let mut rows = Vec::new();
            for rec in history {
                if !same_plate(&rec["Placa"], plate) {
                    return Err(Outcome::Partial);
                }
                let rank = match rec["Estado"].as_str() {
                    Some("VIGENTE") => true,
                    Some("VENCIDO") => false,
                    Some("ANULADO" | "CANCELADO") => continue,
                    _ => return Err(Outcome::Partial),
                };
                let end = rec["FechaFin"]
                    .as_str()
                    .and_then(date_key)
                    .ok_or(Outcome::Partial)?;
                if !rec["FechaInicio"].is_null() {
                    let beg = rec["FechaInicio"]
                        .as_str()
                        .and_then(date_key)
                        .ok_or(Outcome::Partial)?;
                    if beg > end {
                        return Err(Outcome::Partial);
                    }
                }
                rows.push((rank, end, rec));
            }
            rows.sort_by_key(|x| (x.0, x.1));
            let Some((current, end, row)) = rows.pop() else {
                return Err(Outcome::Empty);
            };
            if rows.last().is_some_and(|r| (current && r.0) || end == r.1) {
                return Err(Outcome::Partial);
            }
            normalize(
                Source::ApiSoat,
                plate,
                json!({
                    "placa":plate,"estado":row["Estado"],"fecha_inicio":row["FechaInicio"],
                    "fecha_fin":row["FechaFin"],"uso":row["NombreUsoVehiculo"],
                    "clase":row["NombreClaseVehiculo"],"asientos":row["NumeroAsientos"],
                    "serie":row["NumeroSerieChasis"],"compania":row["NombreCompania"]
                }),
            )
        }
        _ => Err(Outcome::Partial),
    }
}

pub struct Reply {
    pub result: Result<Value, Outcome>,
    pub remaining: Option<u64>,
}
impl Reply {
    pub fn error(err: Outcome) -> Self {
        Self {
            result: Err(err),
            remaining: (err == Outcome::Exhausted).then_some(0),
        }
    }
}
fn no_credit(v: &Value) -> bool {
    let codes = [
        "quota_exceeded",
        "insufficient_credits",
        "credits_exhausted",
        "creditos_insuficientes",
        "saldo_insuficiente",
        "sin_creditos",
        "no_credits",
        "insufficient_balance",
        "monthly_quota_exceeded",
    ];
    for k in ["error", "code", "error_code"] {
        if let Some(s) = v[k].as_str()
            && codes.contains(&s.to_ascii_lowercase().as_str())
        {
            return true;
        }
    }
    ["message", "mensaje", "error"]
        .iter()
        .filter_map(|k| v[*k].as_str())
        .any(|s| {
            let t = s.to_lowercase().replace('é', "e");
            [
                "saldo insuficiente",
                "creditos insuficientes",
                "no tiene creditos",
                "no tienes creditos",
                "no cuenta con creditos",
                "no cuentas con creditos",
                "sin creditos",
                "sin saldo",
                "creditos agotados",
                "cuota mensual agotada",
                "no dispone de creditos",
                "no tienes suficientes creditos",
                "no tiene suficientes creditos",
                "no cuentas con suficientes creditos",
                "no cuenta con suficientes creditos",
                "no tienes saldo suficiente",
                "no tiene saldo suficiente",
                "saldo de creditos insuficiente",
                "ha agotado sus creditos",
                "insufficient credits",
                "no cuenta con saldo",
                "no tienes saldo",
                "saldo agotado",
            ]
            .iter()
            .any(|q| t.contains(q))
        })
}
fn interpret(s: Source, plate: &str, status: u16, retry: Option<&str>, bytes: &[u8]) -> Reply {
    use Outcome::*;
    let v: Value = serde_json::from_slice(bytes).unwrap_or(Value::Null);
    let error = v["error"].as_str().unwrap_or_default();
    let unsuccessful = status != 200
        || v["success"] == false
        || v["status"] == "error"
        || (v["data"].is_null() && (!error.is_empty() || v["error_code"].is_string()));
    if status == 401 || matches!(error, "token_paused" | "ip_not_allowed" | "unauthorized") {
        return Reply::error(Credentials);
    }
    if status == 503 || error == "rate_limit_exceeded" {
        let wait = retry_seconds(retry, SystemTime::now());
        return Reply::error(Limited(if retry.is_none() {
            v["retry_after_seconds"]
                .as_u64()
                .unwrap_or(wait)
                .clamp(2, 31_536_000)
        } else {
            wait
        }));
    }
    if unsuccessful && matches!(status, 200 | 400 | 402 | 403 | 422 | 429) && no_credit(&v) {
        return Reply::error(Exhausted);
    }
    match status {
        403 => return Reply::error(Credentials),
        429 => return Reply::error(Limited(retry_seconds(retry, SystemTime::now()))),
        404 | 204 => return Reply::error(Empty),
        200 if v.is_object() || v.is_array() => {}
        _ => return Reply::error(Failed),
    }
    if v["success"] == false || v["status"] == "sin_datos" {
        return Reply::error(Empty);
    }
    if v["status"] == "error" {
        return Reply::error(Failed);
    }
    let result = normalize(s, plate, v.clone());
    let remaining = if result.is_ok() {
        v["creditos_restantes"]
            .as_u64()
            .filter(|n| *n <= 9_007_199_254_740_991)
    } else {
        None
    };
    Reply { result, remaining }
}
fn request(
    client: &Client,
    s: Source,
    plate: &str,
    key: &str,
) -> Result<reqwest::blocking::RequestBuilder, Outcome> {
    let auth = format!("Bearer {key}");
    if !valid(plate, &auth) {
        return Err(Outcome::Credentials);
    }
    let mut header = HeaderValue::from_str(&auth).map_err(|_| Outcome::Credentials)?;
    header.set_sensitive(true);
    let req = match s {
        Source::LlamiVehicle => client.get(format!("https://api.infopeya.com/v1/placas/{plate}")),
        Source::LlamiSoat => client.get(format!("https://api.infopeya.com/v1/soat/{plate}")),
        Source::ApiVehicle => client
            .post("https://api.json.pe/api/placa")
            .json(&json!({"placa":plate})),
        Source::ApiSoat => client
            .post("https://api.json.pe/api/soat")
            .json(&json!({"placa":plate})),
        _ => return Err(Outcome::Failed),
    };
    Ok(req
        .header(AUTHORIZATION, header)
        .header(ACCEPT, "application/json")
        .header(reqwest::header::CONTENT_TYPE, "application/json"))
}
pub fn lookup(client: &Client, s: Source, plate: &str, key: &str) -> Reply {
    let req = match request(client, s, plate, key) {
        Ok(r) => r,
        Err(e) => return Reply::error(e),
    };
    let Ok(res) = req.send() else {
        return Reply::error(Outcome::Failed);
    };
    let status = res.status().as_u16();
    let retry = res
        .headers()
        .get(RETRY_AFTER)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let mut bytes = Vec::new();
    if res.take(MAX_REPLY + 1).read_to_end(&mut bytes).is_err() || bytes.len() as u64 > MAX_REPLY {
        return Reply::error(Outcome::Failed);
    }
    interpret(s, plate, status, retry.as_deref(), &bytes)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_non_plates_and_invalid_secrets() {
        assert!(valid("AA101X", "Bearer sample"));
        for p in ["00000000", "AAAAAA", "-3/ABC", "xx11jj", "002AA\n"] {
            assert!(!valid(p, "Bearer sample"))
        }
        assert!(!valid("AB1234", "Bearer demo\r\nfoo:bar"))
    }
    #[test]
    fn retry_after_seconds_date_and_fallback() {
        let t = SystemTime::UNIX_EPOCH;
        assert_eq!(retry_seconds(Some("275"), t), 275);
        assert_eq!(retry_seconds(Some("Thu, 01 Jan 1970 00:01:00 GMT"), t), 60);
        assert_eq!(retry_seconds(None, t), BACKOFF);
        assert_eq!(retry_seconds(Some("invalid"), t), BACKOFF)
    }
    #[test]
    fn ignores_unrelated_fields() {
        let result=normalize(Source::ApiVehicle,"AB1234",json!({"data":[{"placa":"AB1-234","marca":"DEMO","propietarios":["privado"],"DNI":"00000000"}]})).unwrap();
        assert_eq!(result["marca"], "DEMO");
        assert!(result.get("DNI").is_none());
        assert!(!result.to_string().contains("privado"))
    }
    #[test]
    fn reject_mismatched_or_ambiguous_results() {
        let row =
            json!({"placa":"AB1234","clase":"MOTO","estado":"VIGENTE","fecha_fin":"2027-02-28"});
        assert!(normalize(Source::ApiSoat, "AB1234", row.clone()).is_ok());
        assert_eq!(
            normalize(Source::ApiSoat, "AC1234", row.clone()),
            Err(Outcome::Partial)
        );
        assert_eq!(
            normalize(Source::ApiSoat, "AB1234", json!([row, row])),
            Err(Outcome::Partial)
        )
    }
}

#[cfg(test)]
mod contract_tests {
    use super::*;
    use Source::*;
    fn llami_car() -> Value {
        json!({"success":true,"placa":"XY2020","parametro":"XY2020","fuente":"placas",
        "creditos_restantes":0,"data":{"placas":{
         "matricula":{"actual":"XY2020","vigente":"XY-2020","anterior":"XY1010","situacion":"EN CIRCULACION"},
         "especificaciones":{"fabricante":"EJEMPLO","version":"DEMO","tono":"NEGRO","anio_fabricacion_modelo":2024,"chasis_vin":"DEMOSERIE12345678","numero_serie":"DEMOSERIE12345678"},
         "titulares":[{"nombre_completo":"SOLO PRUEBAS"}],"inscripcion":{"oficina_zonal":"ICA"}
        }}})
    }
    fn record() -> Value {
        json!({"Estado":"VIGENTE","Placa":"XY2020","FechaInicio":"11/02/2026","FechaFin":"11/02/2027","NombreCompania":"PRUEBA","NombreUsoVehiculo":"PARTICULAR","NombreClaseVehiculo":"MOTOCICLETA","NumeroAsientos":2,"NumeroSerieChasis":"DEMOSERIE12345678","NumeroPoliza":"PRIVADO","NombreContratante":"PRIVADO"})
    }
    fn cover(history: Value) -> Value {
        json!({"success":true,"placa":"XY2020","fuente":"soat","data":{"soat":{"success":true,"data":history}}})
    }
    #[test]
    fn positive_last_credit_retains_payload_and_omits_owners() {
        let got = interpret(
            LlamiVehicle,
            "XY2020",
            200,
            None,
            &serde_json::to_vec(&llami_car()).unwrap(),
        );
        assert_eq!(got.remaining, Some(0));
        let v = got.result.unwrap();
        assert_eq!(v["modelo"], "DEMO");
        assert_eq!(v["anio"], "2024");
        assert_eq!(v["serie"], "DEMOSERIE12345678");
        assert_eq!(v["sede"], "ICA");
        assert!(!v.to_string().contains("SOLO PRUEBAS"))
    }
    #[test]
    fn llami_checks_car_and_live_plate() {
        for path in [
            "/placa",
            "/parametro",
            "/data/placas/matricula/vigente",
            "/data/placas/especificaciones/chasis_vin",
        ] {
            let mut v = llami_car();
            *v.pointer_mut(path).unwrap() = json!("XZ2020");
            assert_eq!(normalize(LlamiVehicle, "XY2020", v), Err(Outcome::Partial));
        }
    }
    #[test]
    fn soat_finds_one_match_and_filters_details() {
        let mut old = record();
        old["Estado"] = json!("VENCIDO");
        old["FechaInicio"] = json!("12/05/2023");
        old["FechaFin"] = json!("12/05/2024");
        let v = normalize(LlamiSoat, "XY2020", cover(json!([old, record()]))).unwrap();
        assert_eq!(v["fecha_fin"], "11/02/2027");
        assert_eq!(v["asientos"], "2");
        assert_eq!(v["uso"], "PARTICULAR");
        assert!(!v.to_string().contains("PRIVADO"));
        let mut older = old.clone();
        older["FechaFin"] = json!("13/05/2023");
        assert_eq!(
            normalize(LlamiSoat, "XY2020", cover(json!([older, old]))).unwrap()["fecha_fin"],
            "12/05/2024"
        );
    }
    #[test]
    fn rejects_inconsistent_soat() {
        assert_eq!(
            normalize(LlamiSoat, "XY2020", cover(json!([record(), record()]))),
            Err(Outcome::Partial)
        );
        for (key, bad) in [
            ("Placa", "YY2020"),
            ("FechaFin", "31/02/2027"),
            ("FechaInicio", "01/01/2029"),
        ] {
            let mut a = record();
            a[key] = json!(bad);
            assert_eq!(
                normalize(LlamiSoat, "XY2020", cover(json!([a]))),
                Err(Outcome::Partial)
            )
        }
        assert_eq!(
            normalize(LlamiSoat, "XY2020", cover(json!([]))),
            Err(Outcome::Empty)
        )
    }
    #[test]
    fn spent_balance_differs_from_temporary_limit_or_denial() {
        let body = |status, x: Value| {
            interpret(
                LlamiVehicle,
                "XY2020",
                status,
                None,
                &x.to_string().into_bytes(),
            )
            .result
        };
        assert_eq!(
            body(429, json!({"error":"quota_exceeded"})),
            Err(Outcome::Exhausted)
        );
        assert_eq!(
            body(
                429,
                json!({"error":"rate_limit_exceeded","retry_after_seconds":34})
            ),
            Err(Outcome::Limited(34))
        );
        assert_eq!(body(429, json!({})), Err(Outcome::Limited(120)));
        assert_eq!(
            body(401, json!({"message":"sin saldo"})),
            Err(Outcome::Credentials)
        );
        assert_eq!(
            body(403, json!({"error":"ip_not_allowed"})),
            Err(Outcome::Credentials)
        );
        assert_eq!(
            body(502, json!({"error":"quota_exceeded"})),
            Err(Outcome::Failed)
        );
        assert_eq!(body(404, json!({"error":"not_found"})), Err(Outcome::Empty));
        let fail = br#"{"success":false,"message":"Saldo insuficiente"}"#;
        for code in [200, 400, 402, 403, 422, 429] {
            assert_eq!(
                interpret(ApiSoat, "XY2020", code, None, fail).result,
                Err(Outcome::Exhausted)
            );
        }
    }
    #[test]
    fn explicit_out_of_credit_and_neutral_messages() {
        for message in [
            "No cuentas con suficientes créditos",
            "Saldo de créditos insuficiente",
            "Ha agotado sus créditos",
            "Insufficient credits",
        ] {
            let body = json!({"success":false,"message":message}).to_string();
            assert_eq!(
                interpret(ApiVehicle, "XY2020", 200, None, body.as_bytes()).result,
                Err(Outcome::Exhausted)
            );
        }
        assert_eq!(
            interpret(
                ApiVehicle,
                "XY2020",
                200,
                None,
                br#"{"error":"insufficient_credits"}"#
            )
            .result,
            Err(Outcome::Exhausted)
        );
        assert_eq!(
            interpret(
                ApiVehicle,
                "XY2020",
                429,
                None,
                br#"{"message":"Espere un minuto"}"#
            )
            .result,
            Err(Outcome::Limited(120))
        );
        assert_eq!(
            interpret(
                ApiVehicle,
                "XY2020",
                402,
                None,
                br#"{"message":"Plan no habilitado"}"#
            )
            .result,
            Err(Outcome::Failed)
        );
    }
    #[test]
    fn endpoint_methods_and_scopes() {
        let c = client().unwrap();
        for (s, m, url) in [
            (
                LlamiVehicle,
                "GET",
                "https://api.infopeya.com/v1/placas/XY2020",
            ),
            (LlamiSoat, "GET", "https://api.infopeya.com/v1/soat/XY2020"),
            (ApiVehicle, "POST", "https://api.json.pe/api/placa"),
            (ApiSoat, "POST", "https://api.json.pe/api/soat"),
        ] {
            let r = request(&c, s, "XY2020", "clave-ficticia")
                .unwrap()
                .build()
                .unwrap();
            assert_eq!(r.url().as_str(), url);
            assert_eq!(r.method().as_str(), m);
            assert!(r.headers()["authorization"].is_sensitive());
            if m == "GET" {
                assert!(r.body().is_none())
            } else {
                assert_eq!(
                    r.body().unwrap().as_bytes().unwrap(),
                    br#"{"placa":"XY2020"}"#
                )
            }
            assert!(request(&c, s, "00123456", "clave-ficticia").is_err())
        }
        assert!(request(&c, Dni, "XY2020", "clave-ficticia").is_err())
    }
}
