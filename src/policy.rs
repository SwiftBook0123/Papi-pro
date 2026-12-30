//! Per-source coordination. Never put a plate, a document, free text or secrets here.
use serde_json::{Value, json};
use std::{
    collections::VecDeque,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const WINDOW: Duration = Duration::from_secs(120);
const MIN_INTERVAL: Duration = Duration::from_secs(2);
const FAILURES: u8 = 3;
const EVENT_LIMIT: usize = 80;
pub const SOURCES: [Source; 8] = [
    Source::Sunarp,
    Source::Soat,
    Source::Dni,
    Source::Broker,
    Source::ApiVehicle,
    Source::ApiSoat,
    Source::LlamiVehicle,
    Source::LlamiSoat,
];

#[derive(Debug, Copy, Clone, PartialEq, Eq)]
pub enum Source {
    Sunarp,
    Soat,
    Dni,
    Broker,
    ApiVehicle,
    ApiSoat,
    LlamiVehicle,
    LlamiSoat,
}
impl Source {
    pub fn name(self) -> &'static str {
        match self {
            Self::Sunarp => "sunarp",
            Self::Soat => "soat",
            Self::Dni => "dni",
            Self::Broker => "broker",
            Self::ApiVehicle => "api-placa",
            Self::ApiSoat => "api-soat",
            Self::LlamiVehicle => "llami-placa",
            Self::LlamiSoat => "llami-soat",
        }
    }
    pub fn portal(value: &str) -> Option<Self> {
        SOURCES.into_iter().find(|s| !s.api() && s.name() == value)
    }
    fn api(self) -> bool {
        matches!(
            self,
            Self::ApiVehicle | Self::ApiSoat | Self::LlamiVehicle | Self::LlamiSoat
        )
    }
}

#[derive(Debug, Copy, Clone, PartialEq, Eq)]
pub enum Outcome {
    Ok,
    Empty,
    Partial,
    Failed,
    Cancelled,
    Credentials,
    Exhausted,
    Expired,
    Limited(u64),
    WaitForUser,
}
impl Outcome {
    pub fn portal(v: &str) -> Option<Self> {
        Some(match v {
            "ok" => Self::Ok,
            "empty" => Self::Empty,
            "partial" => Self::Partial,
            "cancel" => Self::Cancelled,
            "failure" => Self::Failed,
            "human" => Self::WaitForUser,
            _ => return None,
        })
    }
    fn code(self) -> &'static str {
        match self {
            Self::Ok => "completa",
            Self::Empty => "sin_resultado",
            Self::Partial => "revisar",
            Self::Failed => "fallo",
            Self::Cancelled => "detenida",
            Self::Credentials => "credencial",
            Self::Exhausted => "sin_saldo",
            Self::Expired => "caducada",
            Self::Limited(_) => "limite",
            Self::WaitForUser => "intervencion",
        }
    }
}
#[derive(Default)]
struct Slot {
    in_flight: Option<(u64, Instant, Instant)>,
    failures: u8,
    allowed_after: Option<Instant>,
    circuit_until: Option<Instant>,
    human: bool,
}
#[derive(Debug, PartialEq, Eq)]
pub struct Denied {
    pub reason: &'static str,
    pub seconds: u64,
}

fn seconds(left: Duration) -> u64 {
    left.as_secs() + u64::from(left.subsec_nanos() != 0)
}

impl Slot {
    fn denied(&self, now: Instant) -> Option<Denied> {
        if let Some((_, _, end)) = self.in_flight.filter(|(_, _, end)| *end > now) {
            return Some(Denied {
                reason: "en_curso",
                seconds: seconds(end - now),
            });
        }
        if let Some(end) = self.circuit_until.filter(|end| *end > now) {
            return Some(Denied {
                reason: "pausa",
                seconds: seconds(end - now),
            });
        }
        if let Some(end) = self.allowed_after.filter(|end| *end > now) {
            return Some(Denied {
                reason: "intervalo",
                seconds: seconds(end - now),
            });
        }
        None
    }
    fn failed(&mut self, now: Instant) {
        self.failures = self.failures.saturating_add(1);
        if self.failures >= FAILURES {
            self.circuit_until = Some(now + WINDOW)
        }
    }
}
#[derive(Default)]
pub struct Control {
    slots: [Slot; SOURCES.len()],
    serial: u64,
    events: VecDeque<Value>,
}

impl Control {
    fn log(&mut self, s: Source, event: &'static str, elapsed: Duration) {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        if self.events.len() >= EVENT_LIMIT {
            self.events.pop_front();
        }
        self.events.push_back(
            json!({"ts":stamp,"source":s.name(),"event":event,"ms":elapsed.as_millis() as u64}),
        )
    }
    fn expire(&mut self, s: Source, now: Instant) {
        let slot = &mut self.slots[s as usize];
        if let Some((_, start, _)) = slot.in_flight.filter(|(_, _, end)| *end <= now) {
            slot.in_flight = None;
            if !slot.human {
                slot.failed(now)
            }
            slot.human = false;
            self.log(s, Outcome::Expired.code(), now - start)
        }
    }
    pub fn begin(&mut self, s: Source, now: Instant) -> Result<u64, Denied> {
        self.expire(s, now);
        let slot = &mut self.slots[s as usize];
        if let Some(reason) = slot.denied(now) {
            return Err(reason);
        }
        self.serial += 1;
        let mut byte = [0u8];
        let _ = getrandom::fill(&mut byte);
        // Small positive jitter spreads coincident client requests without reducing the floor.
        slot.allowed_after = Some(now + MIN_INTERVAL + Duration::from_millis(byte[0] as u64));
        let ttl = if s.api() { 30 } else { 540 };
        slot.in_flight = Some((self.serial, now, now + Duration::from_secs(ttl)));
        slot.human = false;
        self.log(s, "inicio", Duration::ZERO);
        Ok(self.serial)
    }
    pub fn finish(&mut self, s: Source, lease: u64, result: Outcome, now: Instant) -> bool {
        self.expire(s, now);
        let slot = &mut self.slots[s as usize];
        let Some((active, start, _)) = slot.in_flight else {
            return false;
        };
        if active != lease {
            return false;
        }
        if result == Outcome::WaitForUser {
            if !slot.human {
                slot.human = true;
                self.log(s, result.code(), now - start)
            }
            return true;
        }
        slot.in_flight = None;
        match result {
            Outcome::Ok | Outcome::Empty | Outcome::Partial => {
                slot.failures = 0;
                slot.circuit_until = None
            }
            Outcome::Failed | Outcome::Expired => slot.failed(now),
            Outcome::Limited(wait) => {
                // One API account, two routes. Honor the most restrictive provider cooldown.
                let deadline = now + Duration::from_secs(wait.max(2));
                let related = match s {
                    Source::LlamiVehicle | Source::LlamiSoat => {
                        [Source::LlamiVehicle, Source::LlamiSoat]
                    }
                    _ => [Source::ApiVehicle, Source::ApiSoat],
                };
                for k in related {
                    let p = &mut self.slots[k as usize];
                    p.circuit_until = Some(p.circuit_until.map_or(deadline, |d| d.max(deadline)));
                }
            }
            _ => {}
        }
        self.log(s, result.code(), now - start);
        true
    }
    pub fn snapshot(&mut self, now: Instant) -> Value {
        let services=SOURCES.map(|s|{
            self.expire(s,now);
            let slot=&self.slots[s as usize];
            let deny=slot.denied(now);
            let status=if slot.in_flight.is_some()&&slot.human{"intervencion"}else{deny.as_ref().map_or("lista",|e|e.reason)};
            json!({"source":s.name(),"state":status,"retry":deny.map_or(0,|e|e.seconds),"failures":slot.failures})
        });
        json!({"version":env!("CARGO_PKG_VERSION"),"sources":services,"events":self.events})
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Outcome::*;
    use Source::*;
    #[test]
    fn single_flight_and_spacing() {
        let mut c = Control::default();
        let t = Instant::now();
        let a = c.begin(Sunarp, t).unwrap();
        assert_eq!(c.begin(Sunarp, t).unwrap_err().reason, "en_curso");
        assert!(c.begin(Dni, t).is_ok());
        assert!(c.finish(Sunarp, a, Ok, t));
        assert!(!c.finish(Sunarp, a, Failed, t));
        assert_eq!(
            c.begin(Sunarp, t + Duration::from_secs(1))
                .unwrap_err()
                .reason,
            "intervalo"
        );
        assert!(c.begin(Sunarp, t + Duration::from_secs(3)).is_ok());
    }
    #[test]
    fn circuit_then_one_trial() {
        let mut c = Control::default();
        let mut t = Instant::now();
        for _ in 0..3 {
            let a = c.begin(Soat, t).unwrap();
            c.finish(Soat, a, Failed, t);
            t += Duration::from_secs(3)
        }
        assert_eq!(c.begin(Soat, t).unwrap_err().reason, "pausa");
        assert!(c.begin(Sunarp, t).is_ok());
        t += WINDOW;
        let a = c.begin(Soat, t).unwrap();
        assert!(c.begin(Soat, t).is_err());
        c.finish(Soat, a, Ok, t);
        assert_eq!(c.slots[Soat as usize].failures, 0)
    }
    #[test]
    fn stale_completion_cannot_override_new_job() {
        let mut c = Control::default();
        let t = Instant::now();
        let a = c.begin(Dni, t).unwrap();
        let later = t + Duration::from_secs(560);
        let b = c.begin(Dni, later).unwrap();
        assert!(!c.finish(Dni, a, Ok, later));
        assert!(c.finish(Dni, b, Cancelled, later));
    }
    #[test]
    fn challenge_is_not_an_outage() {
        let mut c = Control::default();
        let t = Instant::now();
        let a = c.begin(Dni, t).unwrap();
        assert!(c.finish(Dni, a, WaitForUser, t));
        assert_eq!(c.snapshot(t)["sources"][2]["state"], "intervencion");
        let later = t + Duration::from_secs(560);
        assert_eq!(c.snapshot(later)["sources"][2]["failures"], 0);
    }
    #[test]
    fn provider_cooldown_shared() {
        let mut c = Control::default();
        let t = Instant::now();
        let a = c.begin(ApiSoat, t).unwrap();
        c.finish(ApiSoat, a, Limited(300), t);
        assert_eq!(c.begin(ApiVehicle, t).unwrap_err().seconds, 300);
        assert!(c.begin(Soat, t).is_ok());
        assert!(c.begin(LlamiSoat, t).is_ok());
        assert!(c.begin(ApiVehicle, t + Duration::from_secs(300)).is_ok())
    }
    #[test]
    fn distinct_provider_backoff() {
        let t = Instant::now();
        let mut c = Control::default();
        let id = c.begin(LlamiVehicle, t).unwrap();
        c.finish(LlamiVehicle, id, Limited(23), t);
        assert_eq!(c.begin(LlamiSoat, t).unwrap_err().seconds, 23);
        assert!(c.begin(ApiSoat, t).is_ok());
        assert!(Source::portal("llami-placa").is_none());
    }
    #[test]
    fn bounded_events_and_restricted_vocabulary() {
        let mut c = Control::default();
        let mut t = Instant::now();
        for _ in 0..100 {
            let a = c.begin(Dni, t).unwrap();
            c.finish(Dni, a, Empty, t);
            t += Duration::from_secs(3)
        }
        assert_eq!(c.events.len(), EVENT_LIMIT);
        assert!(Source::portal("api-soat").is_none());
        assert!(Outcome::portal("client@example.com").is_none())
    }
}
