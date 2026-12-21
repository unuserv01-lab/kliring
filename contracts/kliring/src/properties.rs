// Independent oracle: generate the *residual* first, add flows to construct
// an original book, then compare every decoded edge and member to the seed.
use super::*;
use soroban_sdk::{
    symbol_short,
    testutils::{Address as _, EnvTestConfig},
};
struct Rand(u64);
impl Rand {
    fn draw(&mut self, n: usize) -> usize {
        self.0 = self
            .0
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        ((self.0 >> 32) as usize) % n
    }
}
fn net(m: &[[i128; 8]; 8]) -> [i128; 8] {
    core::array::from_fn(|a| (0..8).map(|b| m[b][a] - m[a][b]).sum())
}
#[test]
fn seed_20261221_valid_and_negative() {
    let mut r = Rand(20261221);
    for case in 0..1024 {
        let mut e = Env::default();
        e.set_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        let n = 3 + r.draw(6);
        let mut members = Vec::new(&e);
        for _ in 0..n {
            members.push_back(Address::generate(&e))
        }
        let mut flow = [[0i128; 8]; 8];
        let mut cycles = Vec::new(&e);
        for _ in 0..1 + r.draw(3) {
            let len = 3 + r.draw(n.min(5) - 2);
            let mut v = [0, 1, 2, 3, 4, 5, 6, 7];
            for j in 0..len {
                v.swap(j, j + r.draw(n - j))
            }
            let d = (2 + r.draw(1_000_000)) as i128;
            for k in 0..len {
                flow[v[k] as usize][v[(k + 1) % len] as usize] += d
            }
            cycles.push_back(Cycle {
                vertices: Vec::from_slice(&e, &v[..len]),
                delta: d,
            });
        }
        let mut residual = [[0i128; 8]; 8];
        let mut original = flow;
        let mut edges = Vec::new(&e);
        let mut remaining = Vec::new(&e);
        let mut consents = Vec::new(&e);
        let mut score = 0;
        let mut gross_after = 0;
        for i in 0..n {
            let cap = flow[i].iter().sum::<i128>();
            score += cap;
            consents.push_back(Mandate {
                cap: cap.max(1),
                used: 0,
                status: Consent::Active,
            });
            for j in 0..n {
                if flow[i][j] == 0 {
                    continue;
                }
                residual[i][j] = r.draw(10000) as i128;
                gross_after += residual[i][j];
                original[i][j] += residual[i][j];
                remaining.push_back(original[i][j]);
                edges.push_back(Edge {
                    from: i as u32,
                    to: j as u32,
                    amount: original[i][j],
                });
            }
        }
        let book = Book {
            members,
            edges,
            unit: symbol_short!("DEMO"),
            grant_end: 100,
            bid_end: 200,
            apply_end: 300,
        };
        kernel::validate(&book, 0).unwrap();
        let mut s = State {
            book,
            remaining,
            consents,
            terminal: Terminal::Open,
            book_hash: BytesN::from_array(&e, &[0; 32]),
            best: Vec::new(&e),
        };
        let got = kernel::evaluate(&s, &cycles).unwrap();
        assert_eq!((score, gross_after), (got.score, got.gross_after));
        let mut decoded = [[0i128; 8]; 8];
        for (i, a) in s.book.edges.iter().enumerate() {
            decoded[a.from as usize][a.to as usize] = got.remaining.get(i as u32).unwrap()
        }
        assert_eq!(decoded, residual);
        assert_eq!(net(&decoded), net(&original));
        for i in 0..8 {
            assert_eq!(got.used[i], flow[i].iter().sum::<i128>())
        }
        let mut c = cycles.get(0).unwrap();
        let a = c.vertices.get(0).unwrap();
        let want = match case % 4 {
            0 => {
                c.delta = 0;
                Error::BadAmount
            }
            1 => {
                c.vertices.set(1, a);
                Error::RepeatedVertex
            }
            2 => {
                c.vertices.set(0, n as u32);
                Error::BadIndex
            }
            _ => {
                let mut m = s.consents.get(a).unwrap();
                m.cap -= 1;
                s.consents.set(a, m);
                Error::CapExceeded
            }
        };
        cycles.set(0, c);
        assert_eq!(kernel::evaluate(&s, &cycles).err(), Some(want));
    }
    std::println!("seed=20261221 valid=1024 negative=1024");
}
