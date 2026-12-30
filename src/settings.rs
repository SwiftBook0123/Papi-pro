//! The two keys never return to the UI. The optional Windows record is specific to JOSH.
use crate::policy::Source;
use serde_json::{Value, json};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Partner {
    Llami,
    Json,
}
impl Partner {
    pub fn id(self) -> &'static str {
        match self {
            Self::Llami => "llami",
            Self::Json => "json",
        }
    }
    pub fn route(self, soat: bool) -> Source {
        match (self, soat) {
            (Self::Llami, false) => Source::LlamiVehicle,
            (Self::Llami, true) => Source::LlamiSoat,
            (Self::Json, false) => Source::ApiVehicle,
            (Self::Json, true) => Source::ApiSoat,
        }
    }
    fn alternate(self) -> Self {
        if self == Self::Llami {
            Self::Json
        } else {
            Self::Llami
        }
    }
    fn price(self) -> u64 {
        if self == Self::Llami { 1 } else { 5 }
    }
}
use Partner::*;
#[derive(Clone, Default)]
struct Account {
    key: String,
    remaining: Option<u64>,
}
impl Account {
    fn exhausted(&self, p: Partner) -> bool {
        self.remaining.is_some_and(|n| n < p.price())
    }
    fn summary(&self, p: Partner) -> Value {
        json!({"ready":!self.key.is_empty(),"balance":self.remaining,"empty":self.exhausted(p)})
    }
}
#[derive(Clone)]
pub struct Config {
    accounts: [Account; 2],
    primary: Partner,
    mode: &'static str,
    fallback: bool,
    remember: bool,
    storage_issue: bool,
    pub local_test: bool,
    pub revision: u64,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            accounts: Default::default(),
            primary: Llami,
            mode: "auto",
            fallback: true,
            remember: false,
            storage_issue: false,
            local_test: false,
            revision: 0,
        }
    }
}
pub fn valid_key(s: &str) -> bool {
    (5..=900).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_graphic())
}
impl Config {
    pub fn start() -> Self {
        let mut c = Self::default();
        if std::env::args_os().any(|a| a == "--prueba-local") {
            c.local_test = true;
            return c;
        }
        match vault::read() {
            Ok(Some(bytes)) => {
                if let Ok(v) = serde_json::from_slice::<Value>(&bytes)
                    && let Ok(next) = c.updated(&v)
                    && next.remember
                {
                    return next;
                }
                c.storage_issue = true;
            }
            Err(()) => c.storage_issue = true,
            _ => {}
        }
        c
    }
    fn acct(&self, p: Partner) -> &Account {
        &self.accounts[p as usize]
    }
    pub fn key(&self, p: Partner) -> &str {
        &self.acct(p).key
    }
    pub fn next(&self) -> Option<Partner> {
        if self.mode != "api" {
            return None;
        }
        [self.primary, self.primary.alternate()]
            .into_iter()
            .find(|&p| {
                (p == self.primary || self.fallback)
                    && !self.key(p).is_empty()
                    && !self.acct(p).exhausted(p)
            })
    }
    pub fn balance(&mut self, p: Partner, remaining: Option<u64>) {
        if let Some(n) = remaining {
            let a = &mut self.accounts[p as usize];
            // A late reply from another tab must not revive exhausted credit.
            a.remaining = Some(a.remaining.map_or(n, |old| old.min(n)));
        }
    }
    pub fn status(&self) -> Value {
        json!({"revision":self.revision,"primary":self.primary.id(),"mode":self.mode,
          "fallback":self.fallback,"remember":self.remember,"canRemember":vault::AVAILABLE&&!self.local_test,
          "storageIssue":self.storage_issue,"active":self.next().map(Partner::id),
          "llami":self.acct(Llami).summary(Llami),"json":self.acct(Json).summary(Json)})
    }
    fn updated(&self, v: &Value) -> Result<Self, &'static str> {
        let mut next = self.clone();
        next.mode = match v["mode"].as_str() {
            Some("api") => "api",
            Some("bridge") => "bridge",
            Some("manual") => "manual",
            _ => return Err("metodo"),
        };
        next.primary = match v["primary"].as_str() {
            Some("llami") => Llami,
            Some("json") => Json,
            _ => return Err("fuente"),
        };
        next.fallback = v["fallback"].as_bool().ok_or("entrada")?;
        next.remember = v["remember"].as_bool().ok_or("entrada")?;
        if next.remember && (!vault::AVAILABLE || self.local_test) {
            return Err("almacen");
        }
        for p in [Llami, Json] {
            let a = &mut next.accounts[p as usize];
            match v.get(p.id()) {
                Some(Value::Null) => *a = Account::default(),
                Some(Value::String(key)) if valid_key(key) => {
                    *a = Account {
                        key: key.clone(),
                        remaining: None,
                    }
                }
                None => {}
                _ => return Err("clave"),
            }
            if v["reset"].as_bool() == Some(true) {
                a.remaining = None
            }
        }
        if next.mode == "api" && next.key(next.primary).is_empty() {
            return Err("principal");
        }
        if !next.key(Llami).is_empty() && next.key(Llami) == next.key(Json) {
            return Err("repetida");
        }
        if next.key(Llami).is_empty() || next.key(Json).is_empty() {
            next.fallback = false
        }
        if next.accounts.iter().all(|a| a.key.is_empty()) {
            next.remember = false
        }
        next.storage_issue =
            self.storage_issue && !next.remember && v["forget"].as_bool() != Some(true);
        next.revision += 1;
        Ok(next)
    }
    // This structure is only for the user's credential store, never for HTTP responses.
    fn record(&self) -> Vec<u8> {
        let mut obj = json!({"mode":self.mode,"primary":self.primary.id(),"fallback":self.fallback,"remember":true});
        for p in [Llami, Json] {
            if !self.key(p).is_empty() {
                obj[p.id()] = Value::String(self.key(p).into())
            }
        }
        obj.to_string().into_bytes()
    }
    pub fn apply(&mut self, v: &Value) -> Result<(), &'static str> {
        if v["revision"].as_u64() != Some(self.revision) {
            return Err("cambio");
        }
        let next = self.updated(v)?;
        if next.remember {
            vault::save(&next.record()).map_err(|_| "almacen")?
        } else if !self.local_test && (self.remember || v["forget"].as_bool() == Some(true)) {
            vault::remove().map_err(|_| "almacen")?
        }
        *self = next;
        Ok(())
    }
}
#[cfg(any(not(windows), test))]
mod vault {
    pub const AVAILABLE: bool = false;
    pub fn read() -> Result<Option<Vec<u8>>, ()> {
        Ok(None)
    }
    pub fn save(_: &[u8]) -> Result<(), ()> {
        Err(())
    }
    pub fn remove() -> Result<(), ()> {
        Ok(())
    }
}
#[cfg(all(windows, not(test)))]
mod vault {
    use windows_sys::{
        Win32::{
            Foundation::{ERROR_NOT_FOUND, GetLastError},
            Security::Credentials::{
                CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree,
                CredReadW, CredWriteW,
            },
        },
        core::w,
    };
    pub const AVAILABLE: bool = true;
    const NAME: *const u16 = w!("JOSH.SOAT/Proveedores/v1");
    pub fn read() -> Result<Option<Vec<u8>>, ()> {
        let mut raw = std::ptr::null_mut();
        // SAFETY: the target is constant. Copy only the bounded blob before releasing its owner.
        unsafe {
            if CredReadW(NAME, CRED_TYPE_GENERIC, 0, &mut raw) == 0 {
                return if GetLastError() == ERROR_NOT_FOUND {
                    Ok(None)
                } else {
                    Err(())
                };
            }
            if raw.is_null() {
                return Err(());
            }
            let c = &*raw;
            let result =
                if c.CredentialBlob.is_null() || !(1..=2560).contains(&c.CredentialBlobSize) {
                    Err(())
                } else {
                    Ok(Some(
                        std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize)
                            .to_vec(),
                    ))
                };
            CredFree(raw.cast());
            result
        }
    }
    pub fn save(bytes: &[u8]) -> Result<(), ()> {
        if bytes.is_empty() || bytes.len() > 2560 {
            return Err(());
        }
        let item = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: NAME.cast_mut(),
            UserName: w!("JOSH SOAT").cast_mut(),
            CredentialBlob: bytes.as_ptr().cast_mut(),
            CredentialBlobSize: bytes.len() as u32,
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        // SAFETY: WinCred reads the input record synchronously. All backing buffers outlive this call.
        if unsafe { CredWriteW(&item, 0) } != 0 {
            Ok(())
        } else {
            Err(())
        }
    }
    pub fn remove() -> Result<(), ()> {
        // SAFETY: the call is restricted to our fixed application target and generic credential type.
        if unsafe {
            CredDeleteW(NAME, CRED_TYPE_GENERIC, 0) != 0 || GetLastError() == ERROR_NOT_FOUND
        } {
            Ok(())
        } else {
            Err(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn prefs() -> Value {
        json!({"revision":0,"mode":"api","primary":"llami","llami":"simulacion-a","json":"simulacion-b","fallback":true,"remember":false})
    }
    #[test]
    fn switches_at_zero_in_both_directions() {
        let mut c = Config::default();
        c.apply(&prefs()).unwrap();
        assert_eq!(c.next(), Some(Llami));
        c.balance(Llami, Some(1));
        assert_eq!(c.next(), Some(Llami));
        c.balance(Llami, Some(0));
        assert_eq!(c.next(), Some(Json));
        c.balance(Llami, Some(2));
        assert_eq!(c.next(), Some(Json));
        c.balance(Json, Some(4));
        assert_eq!(c.next(), None);
        c.apply(&json!({"revision":1,"mode":"api","primary":"json","fallback":true,"remember":false,"reset":true})).unwrap();
        assert_eq!(c.next(), Some(Json));
        c.balance(Json, Some(0));
        assert_eq!(c.next(), Some(Llami));
    }
    #[test]
    fn replacement_scrubbing_and_opt_out() {
        let mut c = Config::default();
        let mut v = prefs();
        v["fallback"] = json!(false);
        c.apply(&v).unwrap();
        c.balance(Llami, Some(0));
        assert_eq!(c.next(), None);
        assert!(!c.status().to_string().contains("simulacion"));
        assert_eq!(c.apply(&v), Err("cambio"));
        v["revision"] = json!(1);
        v["json"] = Value::Null;
        v["llami"] = json!("otra-clave");
        c.apply(&v).unwrap();
        assert_eq!(c.next(), Some(Llami));
        assert!(c.key(Json).is_empty());
        assert!(!c.status().to_string().contains("otra-clave"));
        v["mode"] = json!("bridge");
        v["revision"] = json!(2);
        v["llami"] = Value::Null;
        c.apply(&v).unwrap();
        assert!(c.key(Llami).is_empty());
        assert_eq!(c.next(), None)
    }
    #[test]
    fn reject_invalid_setup_atomically() {
        let mut c = Config::default();
        for k in ["abc", "xx xx", "hello\r\n", "simulacion-b"] {
            let mut v = prefs();
            v["llami"] = json!(k);
            assert!(c.apply(&v).is_err());
            assert_eq!(c.revision, 0);
        }
        let mut v = prefs();
        v["primary"] = json!("https://invalid.example");
        assert!(c.apply(&v).is_err());
        assert!(c.key(Llami).is_empty() && c.key(Json).is_empty());
    }
}
