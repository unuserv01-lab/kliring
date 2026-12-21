# KLIRING · Blueprint build Stellar Hacks Full Orbit

**21 Desember 2026 · Asia/Jakarta · Soroban Testnet · Solo, Android + CI Linux**

> Dua solver diberi buku kewajiban yang sama. Yang pertama bisa mengurangi 220 unit. Yang kedua mengurangi 450 unit. Kontrak memilih berdasarkan hasil yang dihitung ulang. Setelah satu transaksi, kedelapan posisi neto tetap persis sama.

Status dokumen ini adalah spesifikasi, dengan fixture aritmetika yang telah diperiksa secara lokal. Belum ada eksekusi kontrak di Testnet. Nilai resource aktual, hash, contract ID, dan hasil property test Rust harus berasal dari build Tuan.

## 01 · Keputusan yang mengikat build

**Rabu 23 Desember 2026, 23.59 WIB adalah gerbang keras.** Tiga syarat berikut wajib hijau bersama. Bila satu saja gagal atau buktinya hilang, arsipkan commit, hentikan KLIRING, lanjutkan MENDUA tanpa rework KLIRING. Pukul 23.59 WIB sama dengan 16.59 UTC.

| Syarat | Bukti minimum | Gagal jika |
|---|---|---|
| G1 · Resource | Pengaturan Testnet aktual bertanggal dan beridentitas jaringan, ukuran Wasm terpasang, pengukuran Wasm, simulasi RPC apply, envelope final dan hasil jaringan. Periksa setiap limit yang tersedia | Hanya mencantumkan angka docs, simulasi saja, pengujian dengan limit dinonaktifkan, atau transaksi melebihi limit |
| G2 · Atomisitas | Satu hash SUCCESS yang memanggil apply_cycle satu kali, atas 3 siklus masing-masing 5 simpul, 8 anggota berbeda secara gabungan, 15 edge, 8 mandat sungguhan. Verifikasi pemenang, bruto 500 ke 50, posisi 8/8 dan penolakan eksekusi ulang | Memecah apply, memotong ukuran fixture, memasukkan saldo akhir lewat admin, memakai mock auth di jaringan, atau hanya PENDING |
| G3 · Konservasi | Property test Rust terhadap kernel yang sama dengan kontrak. Simpan seed, jumlah kasus valid dan negatif, hasil CI dan regresi. Periksa setiap anggota, kuota, residu, skor serta rollback | Hanya memeriksa jumlah seluruh neto, hanya satu fixture, atau ada kasus gagal |

Target engineering untuk G3 adalah sedikitnya 1.000 kasus valid dan 1.000 kasus rusak yang sengaja dikonstruksi. Jumlah itu rekomendasi internal. Syarat utama tetap pengujian konservasi yang nyata. Gunakan 80% sebagai alarm awal resource internal. Batas resmi berasal dari jaringan. Jika RPC tidak memberi satu metrik seperti memori aktual, tandai tidak tersedia, sertakan pengukuran Wasm dan SUCCESS, jangan mengisi nol.

**Target submit Senin 28 Desember 20.00 WIB**, 31 jam sebelum penutupan 30 Desember 03.00 WIB. Jangan mulai UI atau mengerjakan MENDUA secara paralel sebelum keputusan gerbang.

### Ruang lingkup

- Satu instance kontrak = satu buku tertutup untuk satu putaran. Satu unit akuntansi sintetis DEMO, jatuh tempo dan persyaratan yang seragam, bilangan bulat. Maksimum 8 anggota dan 15 pasang berarah unik. Satu pasangan searah mewakili satu baris agregat. Demo memakai semua kapasitas.
- Registrasi buku sekaligus, persetujuan per anggota sekaligus untuk semua barisnya. Tidak ada utang yang dapat dikliring sampai seluruh pihak menyetujui buku yang sama. Satu mandat menetapkan batas pengurangan total kewajiban keluar anggota selama satu putaran. Tidak ada dana titipan.
- Dua identitas solver berbeda mengirim penawaran yang benar-benar diverifikasi on-chain. Semua alamat boleh menawar. Kontrak hanya menyimpan penawaran terbaik. Skor sama mempertahankan penawaran pertama yang masuk ledger. Belum ada insentif finansial, lelang tertutup, atau jaminan melawan penyalinan strategi.
- Satu operasi InvokeHostFunction menjalankan seluruh apply. Registrasi, persetujuan dan bid punya transaksi terpisah. Tidak ada transfer pokok, pemanggilan token atau pembayaran saldo sisa. Pengirim transaksi membayar fee jaringan dengan XLM Testnet. Setup akun juga menggunakan XLM uji.
- Tidak membuktikan keaslian faktur, tidak menjamin penyelesaian hukum, dan tidak mengintegrasikan ERP. Semua nominal dan alamat demonstrasi bersifat sintetis. Persetujuan on-chain berlaku untuk instance dan buku itu saja. Duplikasi faktur lintas buku tidak dicegah.
- Privasi komersial belum tersedia. Semua pihak dapat membaca data Testnet. Nol biaya tunai mengandalkan perangkat yang sudah tersedia, GitHub Actions standar di repo publik, dan faucet Testnet.

## 02 · Arsitektur

```mermaid
flowchart TD
    P["HP dan editor"] --> G["Repo publik dan CI Linux"]
    G --> W["Wasm, uji, deployment"]
    W --> K["KLIRING di Soroban"]
    M["Anggota A sampai H"] --> R["Stellar RPC Testnet"]
    R --> K
    K --> S["Snapshot buku dan mandat"]
    S --> A["Solver cepat"]
    S --> B["Solver tiga langkah"]
    A --> R
    B --> R
    K --> E["Bukti transaksi dan residu"]
    E --> V["Pemeriksa independen"]
    V --> U["Dashboard statis di HP"]
```

Tidak ada backend persisten. Runner Node menggunakan Stellar SDK untuk mengirim transaksi dan menyimpan bukti yang sudah difilter. Frontend membaca hasil publik dan bisa menghitung ulang dua solver secara lokal. Label LIVE hanya diberikan bila hasil benar-benar diambil dari RPC. Replay berkas bukti diberi label REPLAY.

### Alur registrasi dan mandat

```mermaid
sequenceDiagram
    participant O as Pendaftar
    participant K as Soroban
    participant M as Anggota
    participant S as Solver
    O->>K: Deploy dengan registrar tetap
    O->>K: register_book dengan daftar dan tenggat
    K->>K: Verifikasi registrar, validasi dan bekukan buku
    K-->>M: Buku lengkap serta book_hash
    loop Setiap anggota
        M->>M: Periksa baris masuk, keluar, cap dan waktu
        M->>K: grant dengan book_hash dan cap sendiri
        K->>K: require_auth pemilik indeks, cegah grant ganda
    end
    alt Semua setuju sebelum batas
        K-->>S: Snapshot siap untuk kompetisi
    else Mandat ditarik atau waktu habis
        K-->>M: Putaran batal atau kedaluwarsa
    end
```

### Alur persaingan, apply dan pembatalan

```mermaid
sequenceDiagram
    participant M as Anggota
    participant S as Solver A dan B
    participant K as Soroban
    participant X as Eksekutor
    S->>K: Baca snapshot yang sama
    S->>S: DFS, hitung delta dan susun rencana
    loop Setiap penawaran
        S->>K: offer dengan solver, hash buku dan rencana
        K->>K: Cek auth, fase, siklus, cap, residu dan skor
        K-->>S: Simpan hanya skor yang lebih tinggi
    end
    alt Pencabutan tercatat sebelum apply
        M->>K: revoke dengan auth pemilik
        K-->>X: Cancelled, seluruh rencana tidak berlaku
    else Batas apply terlewati
        X->>K: expire
        K-->>X: Expired, residu tetap
    else Bid ditutup dan semua mandat berlaku
        X->>K: apply_cycle dengan hash buku dan bid terbaik
        K->>K: Uji ulang rencana dari saldo awal
        alt Salah satu pemeriksaan gagal
            K-->>X: Error tanpa perubahan buku
        else Semua syarat lolos
            K->>K: Commit residu, pemakaian kuota dan Applied
            K-->>X: Ringkasan dan event Applied
        end
    end
```

Waktu memakai detik Unix dari ledger. Pencabutan efektif menurut urutan transaksi di ledger. Pembatalan yang baru disiarkan tidak memiliki prioritas khusus. Setelah Applied tidak ada undo.

## 03 · Repo, urutan file dan tanggung jawab

Nama file adalah rancangan yang akan dibuat. Berkas JSON pendamping perlu disalin ke fixtures/. Kode aplikasi belum disertakan. Label G berarti dibuat sebelum gerbang, S setelah lolos, O opsional.

```text
kliring/
  README.md                          G  cara run, gate dan batas klaim
  LICENSE                            G  pilih MIT untuk kode sendiri, hormati lisensi dependensi
  .gitignore                         G  target/, node_modules/, .env*, .stellar/, kunci dan log mentah
  .env.example                       G  Testnet RPC, tanpa rahasia
  rust-toolchain.toml                G  versi Rust yang sudah lulus CI dan target Wasm
  Cargo.toml                         G  workspace, release overflow-checks
  Cargo.lock                         G  hasil resolusi Rust
  package.json                       G  skrip npm dan SDK, ES modules
  package-lock.json                  G  hasil npm install
  .github/workflows/
    ci.yml                           G  format, unit, property, Wasm dan Node
    gate.yml                         G  workflow_dispatch Testnet dan upload bukti publik
    pages.yml                        O  publikasi web setelah lulus
  contracts/kliring/
    Cargo.toml                       G  cdylib, soroban-sdk, testutils khusus dev
    src/
      lib.rs                         G  entrypoint, auth, fase dan commit tunggal
      types.rs                       G  struct, enum, error, key dan event
      kernel.rs                      G  evaluasi matematis yang dipakai offer dan apply
      test.rs                        G  test host, auth, fase, rollback
      properties.rs                  G  generator, pembanding independen dan seed
      meter.rs                       G  registrasi compiled Wasm dan pencatatan biaya
  fixtures/
    KLIRING-fixture.json             G  vektor acuan offline, expected hanya untuk penguji
  solver/
    cycles.mjs                       S  DFS sederhana dan rotasi kanonis
    strategies.mjs                   S  greedy dan lookahead, batas pencarian
    solver.test.mjs                  S  validasi dua strategi terhadap fixture
  tools/
    rpc.mjs                          G  encoding ScVal, simulate, sign, send, poll
    gate.mjs                         G  buat identitas, deploy, register, grant, offer dan apply
    audit.mjs                        G  hitung ulang dari data mentah, periksa satu hash apply
    serve.mjs                        S  server statis lokal untuk juri
  evidence/
    gate/                            G  hasil pra-gerbang yang difilter
    final/                           S  run baru dari commit final
  web/
    index.html                       S  grafik, pemenang, tabel dan tautan bukti
    app.mjs                          S  muat data, jalankan dua strategi dan replay
    style.css                        S  tata letak portrait
  docs/
    protocol.md                      G  orientasi utang, invariants, cutoff
    demo.md                          S  alur 60 detik dan batas demo
    gate.md                          G  keputusan, waktu, commit dan tautan bukti
```

Agar tetap kecil, tahap G boleh memakai kedua rencana dari expected di fixture sebagai input uji yang dinyatakan eksplisit. Kontrak harus menghitung skor dan memeriksa bukti sendiri. Setelah lolos gerbang, driver final wajib mengambil rencana dari implementasi solver yang tidak membaca expected.

## 04 · Stack dan dependensi

| Komponen | Pilihan | Kebutuhan dan alasan |
|---|---|---|
| Jaringan | Stellar Testnet, Protocol 30 sebagai acuan | Wajib. Baca getNetwork dan settings saat run. Hentikan jika passphrase salah |
| Rust | Stable yang kompatibel, minimal 1.91.0 untuk SDK 30.0.0. Target wasm32v1-none | Wajib. Pin versi persis setelah build pertama sukses |
| Kontrak | soroban-sdk = "=30.0.0" dan fitur testutils di dev-dependencies dengan versi sama | Wajib. Library kontrak, auth, storage, event, pengukuran |
| CLI | Stellar CLI 30.0.1 | Wajib untuk init, build, settings, deploy dan inspeksi |
| Driver | Node.js 22.12+ dengan ESM, fetch, BigInt dan node:test | Wajib untuk integrasi. Pilih patch Node yang didukung SDK saat scaffold |
| SDK JS | @stellar/stellar-sdk 17.4.0 sesuai Resources. Tabel aktivasi Testnet mencatat 17.3.0 | Wajib untuk driver pilihan ini. Cek npm, engines dan smoke test. Bekukan satu versi yang lulus |
| Solver | JavaScript ESM murni, BigInt, tanpa graph library | Wajib setelah gate. Bisa dipakai ulang langsung di browser |
| Wallet | Keypair Testnet sekali pakai dalam memori runner. Satu identitas CLI khusus deployment | Wajib. Tidak perlu ekstensi di HP. Varial atau Stellar Wallets Kit opsional, cek versi sebelum dipakai |
| Frontend | HTML, CSS, SVG, ES modules tanpa bundler | Wajib setelah gate. Tidak perlu React, TypeScript atau Vite |
| Property test | Generator deterministik Rust di dev tests. proptest opsional jika kompatibilitasnya sudah dicek | Wajib menguji properti, crate tambahan opsional. Hindari dependensi yang menghambat build |
| CI | GitHub Actions standard Linux runner pada repo publik, rustup, npm ci | Wajib secara praktis dari HP. Cek versi action checkout, setup-node, upload-artifact dan pin revisi yang diverifikasi |
| Hosting | GitHub Pages atau serve.mjs lokal | Live link opsional. README dengan perintah lokal tetap disiapkan |

Rujukan versi dan perintah [Stellar Versions](https://developers.stellar.org/docs/networks/software-versions), [Setup](https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup), [Full Orbit Resources](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources), [GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage). Perbedaan versi SDK JS di tabel aktivasi dan tab acara perlu dikonfirmasi dengan uji nyata.

## 05 · ABI dan model kepercayaan

### Representasi konseptual

```text
Book      { members: Vec<Address>, edges: Vec<Edge>, unit: Symbol,
            grant_end: u64, bid_end: u64, apply_end: u64 }
Edge      { from: u32, to: u32, amount: i128 }
Mandate   { cap: i128, used: i128, status: Consent }
Cycle     { vertices: Vec<u32>, delta: i128 }
Bid       { solver: Address, cycles: Vec<Cycle>, score: i128, id: BytesN<32> }
State     { book: Book, book_hash: BytesN<32>, consents: Vec<Mandate>,
            remaining: Vec<i128>, best: Option<Bid>, terminal: Terminal }
Receipt   { winner: Address, bid_id: BytesN<32>, score: i128, gross_after: i128 }
Consent   = Missing | Active | Revoked | Consumed
Terminal  = Open | Cancelled | Expired | Applied
Phase     = Empty | Collecting | Bidding | Executable | Cancelled | Expired | Applied
Key       = Registrar | State
```

Tipe di atas menjelaskan ABI, bukan kode siap kompilasi. Gunakan tipe soroban_sdk dan anotasi contracttype, contracterror serta contractevent. ID edge adalah indeks baris permanen pada buku. ID anggota adalah indeks alamat. Unit DEMO tidak punya harga pasar. Gunakan batas desain 1 sampai 10^12 per edge dan cap, dengan checked arithmetic. Semua nilai nominal JSON berupa string desimal. Konversi BigInt di JS dan i128 di Rust. Jangan mengubah nilai uang melalui Number.

**Storage.** Gunakan instance storage untuk Registrar dan satu State terbatas. Buku asli tidak pernah diubah. Remaining awal sama dengan nominal edge, urutan tetap. Inisialisasi consents sepanjang anggota. Tidak ada daftar bid tak terbatas. Ukur ukuran entry instance sesungguhnya termasuk serialisasi, jangan mengasumsikan ukuran JSON. Tempatkan log historis di event dan bukti transaksi. Jika ukuran melewati limit sebelum gate, pisahkan Book yang hanya dibaca dari State dengan satu persistent key dan ukur ulang. Jika memerlukan pemecahan apply menjadi beberapa transaksi, gate gagal.

**Hash.** Hitung book_hash di kontrak dari XDR kanonis tuple berisi domain KLIRING_V1, network ID, contract ID dan Book lengkap. Hitung bid_id dari domain berbeda, book_hash, alamat solver dan rencana berurutan. Sertakan parameter persis yang ditandatangani dalam grant. Gunakan primitive SDK, tanpa protokol tanda tangan custom. Sebelum menyetujui, client memuat dan memeriksa data yang terikat hash. Tidak menerima hash dari UI tanpa mengecek sumber.

### Interface yang harus diimplementasikan

| Fungsi | Otorisasi | Perilaku |
|---|---|---|
| __constructor(registrar) | Penetapan bagian dari deployment | Simpan registrar sekali, tanpa setter, upgrade atau reset |
| register_book(book) → hash | Registrar tersimpan memanggil require_auth | Sekali. Cek ukuran, keunikan, urutan waktu, unit, indeks, nominal. Buat usulan beku |
| grant(index, expected_book, cap) | members[index].require_auth() | Hanya sebelum grant_end, satu kali, cap positif. Menyetujui seluruh baris masuk/keluar terkait dan batas kliring. Berlaku sampai apply_end eksklusif |
| revoke(index, expected_book) | Pemilik mandat aktif | Sebelum apply dan sebelum kedaluwarsa. Batalkan seluruh putaran termasuk pemenang sementara. Tidak menghapus catatan lama |
| offer(solver, expected_book, cycles) → score | solver.require_auth() | Hanya pada fase bidding. Evaluasi di salinan lokal, tidak mengurangi saldo atau kuota. Simpan jika skor lebih tinggi |
| apply_cycle(expected_book, expected_bid) → Receipt | Siapa saja boleh membayar fee dan memicu | Hanya saat executable, ambil best dari storage, cek hash, mandat, tenggat dan skor ulang. Commit satu kali |
| expire() | Siapa saja | Catat Expired hanya bila waktunya benar. Pemeriksaan waktu tetap berlaku walau belum ada pemanggil expire |
| snapshot() → State dan phase() → Phase | Baca publik | Pertahankan respons di bawah limit. Jika diperlukan pecah getter saja menjadi book(), mandates(), best(), result() |

**Aturan waktu yang tidak tumpang tindih.** Saat registrasi pastikan now < grant_end < bid_end < apply_end. Bidding mulai ketika semua telah grant, meski grant_end belum tercapai. Jika grant_end sudah lewat saat persetujuan belum lengkap, putaran expired. Saat semua grant dan now < bid_end, boleh offer. Saat bid_end ≤ now < apply_end dan best tersedia, boleh apply. Tanpa best setelah bid_end, tetapkan expired. Mulai now ≥ apply_end selalu expired untuk putaran terbuka. Status terminal yang sudah tersimpan mengalahkan jam. Gunakan waktu ledger, bukan jam HP atau waktu yang dikirim solver.

**Otorisasi.** Setiap grant adalah transaksi terpisah dengan source pemilik, termasuk A jika juga registrar. Tidak ada biaya tanda tangan delapan pihak pada apply. Gunakan require_auth pada fungsi tingkat atas. Tidak ada admin yang bisa memaksakan persetujuan, mengubah alamat atau mengurangi nilai setelah register. Soroban melindungi otorisasi transaksi. Terminal, hash dan aturan grant satu kali melindungi semantik aplikasi. Salinan plan yang diajukan ulang sebagai transaksi baru tidak mengubah hasil setelah Applied.

**Events ringkas.** BookRegistered(hash, n, m), Granted(index, cap), Revoked(index), BestChanged(solver, bid_id, score), Applied(bid_id, score, gross_after), Expired(). Ambil kebalikan perubahan dari buku awal dan plan pada bukti. Jangan mengirim seluruh graf lewat event. Untuk bid kalah yang ditolak, simpan hasil simulasi berlabel, jangan membuat hash sukses fiktif.

**Error domain.** AlreadyRegistered, WrongBook, BadGraph, BadIndex, WrongPhase, DuplicateGrant, IncompleteConsent, Revoked, Expired, BadCycleCount, BadCycleLength, RepeatedVertex, MissingEdge, BadAmount, InsufficientEdge, CapExceeded, NotImproved, NoBid, StaleBid, NetChanged, ScoreMismatch, Overflow, AlreadyApplied. Kegagalan require_auth ditangani oleh host. Hindari penulisan sebelum validasi lengkap. Jika terjadi error, kembalikan error kontrak yang menggagalkan invokasi.

## 06 · Solver dan bukti konservasi

Setiap panah i → j berarti i berutang kepada j. Neto N(i) = total masuk − total keluar. Bruto G = jumlah semua edge, setiap utang dihitung sekali. Indeks anggota dimulai dari nol. Hanya satu mata unit dan tidak ada kurs.

### Pencarian di luar chain

1. Ambil snapshot setelah 8/8 grant. Kedua solver memakai book_hash yang sama dan daftar cap yang dibaca dari kontrak. Input solver tidak berisi expected. Pisahkan fixture penguji dari masukan produksi demo.
2. Bentuk indeks arah dari pasangan anggota ke indeks edge dan adjacency terurut. DFS dari setiap s. Tandai simpul pada jalur, kedalaman paling banyak lima simpul. Kunjungi hanya simpul berindeks lebih besar dari s. Kembali ke s hanya untuk menutup siklus sepanjang 3–5. Simpan jalur tanpa menulis s lagi. Rotasi siklus hilang, arah terbalik hanya valid jika semua edge arah itu ada.
3. Untuk tiap kandidat cari delta maksimum yang masih layak, minimum antara semua saldo edge jalur termasuk edge penutup dan kuota tersisa semua peserta jalur. Lewati nol. Skor lokal = panjang × delta. Sesudah memilih satu siklus, kurangi residual dan cap pada salinan sebelum mengevaluasi kandidat berikutnya.
4. Solver Cepat memilih delta terbesar, lalu panjang terpendek, lalu urutan indeks terkecil. Berhenti setelah tiga pilihan atau habis kandidat. Tujuannya memperlihatkan efek keputusan lokal.
5. Solver Tiga Langkah mencoba setiap urutan maksimal tiga siklus dengan delta maksimum di masing-masing langkah. Bandingkan semua prefiks termasuk solusi dua siklus. Pilih skor total terbesar. Untuk skor sama gunakan urutan leksikografis tuple (vertices, delta) dari rencana, angka dibandingkan numerik. Hentikan pencarian setelah 10.000 prefiks yang dimasuki atau 1.000.000 evaluasi kandidat, mana dahulu. Catat truncated. Gunakan greedy sebagai incumbent agar cutoff tidak menghasilkan solusi lebih buruk.
6. Jika batas atas min(G, jumlah cap) sudah tercapai, boleh berhenti pada solver live. Untuk mereproduksi jumlah 1.277 prefiks dalam fixture, nonaktifkan penghentian karena optimal, tetap gunakan batas kerja. Nilai kontrak hanya membandingkan solusi sah yang sempat masuk sebelum cutoff.

**Kompleksitas.** Untuk n ≤ 8, panjang 3–5 memberi batas atas 112 + 420 + 1.344 = 1.876 siklus terarah unik pada graf lengkap. Buku MVP jauh lebih kecil karena m ≤ 15. DFS dibatasi O(n^5) dengan adjacency matriks. Misalkan C jumlah siklus yang ditemukan. Greedy memakai paling banyak 3C evaluasi. Lookahead tanpa cutoff menelusuri sampai 1 + C + C² + C³ prefiks dan paling banyak C + C² + C³ evaluasi jalur, masing-masing memeriksa paling banyak lima edge. Gunakan DFS dengan salinan lokal berukuran tetap, bukan menyimpan semua permutasi. Strategi delta maksimum tidak menjamin optimum global pada graf umum.

### Kernel Soroban yang dipakai dua kali

```text
evaluate(snapshot, cycles)
  pastikan 1..3 siklus dan 3..5 simpul unik per siklus
  buat salinan remaining dan used, hitung net_before dan gross_before
  untuk tiap siklus sesuai urutan
    pastikan delta > 0, indeks semua anggota valid dan mandat aktif
    untuk setiap pasangan v[i] ke v[(i+1) mod k]
      cari satu edge yang sesuai, tolak jika hilang
      kurangi delta dari saldonya, tolak hasil negatif
      tambah delta ke used milik pengutang, tolak jika melampaui cap
    tambah k × delta ke skor dengan aritmetika diperiksa
  hitung net_after dan gross_after dari seluruh edge sisa
  tuntut setiap net_before[i] = net_after[i]
  tuntut score = gross_before − gross_after = jumlah kenaikan used
  kembalikan calon perubahan, tanpa menyentuh storage
```

Tolak pemrosesan panjang berlebih sebelum melakukan iterasi mahal. Struktur bounded Vec dengan loop pencarian linear sudah cukup untuk 15 edge. Maksimum 15 langkah × 15 perbandingan edge = 225 perbandingan arah, ditambah cek anggota, nominal dan neto. Ini estimasi pekerjaan algoritmik, bukan angka instruksi Soroban. Bila perlu, konversi input sekali ke buffer Rust lokal dan hindari clone Vec host di dalam loop. Saat offer hanya bid terbaik yang boleh berubah. Saat apply, jalankan evaluate ulang, lalu simpan semua residu dan used serta tandai semua mandat Consumed dan terminal Applied dalam satu commit. Sisa kuota yang tidak digunakan ikut berakhir.

**Mengapa neto tetap.** Dalam satu siklus, setiap peserta kehilangan tepat delta dari piutang masuk dan delta dari kewajiban keluar. Perubahan neto adalah −delta − (−delta) = 0. Satu siklus k anggota menurunkan bruto sebesar k × delta. Komposisi tiga siklus tetap menjaga setiap neto walaupun ada peserta dan edge yang dipakai berulang, selama semua pengurangan memakai saldo terbaru. Jumlah semua neto bernilai nol pada graf apa pun sehingga pemeriksaan global saja tidak cukup.

**Batas keselamatan.** Conservasi nominal tidak memastikan kedua piutang identik dari sisi risiko, jatuh tempo atau kualitas pihak lawan. Karena itu gunakan satu kelas kewajiban sintetis dan persetujuan penuh. Tidak ada pernyataan bahwa kewajiban dunia nyata otomatis gugur.

## 07 · Fixture pembeda yang bisa direproduksi

Buka KLIRING-fixture.json. Indeks 0 sampai 7 memetakan A sampai H. Buat alamat publik saat run dan pertahankan urutan. Unit DEMO. Tidak ada identitas atau nominal bisnis riil. Nilai expected hanya oracle uji.

| Edge ID | Lima edge beserta nilai awal | Delta penawaran unggul | Sisa sesuai urutan |
|---|---|---:|---|
| 0–4 | A→E 40, E→D 40, D→C 40, C→B 40, B→A 40 | 40 | 0, 0, 0, 0, 0 |
| 5–9 | A→F 30, F→D 45, D→B 40, B→H 40, H→A 35 | 30 | 0, 15, 10, 10, 5 |
| 10–14 | A→C 20, C→H 20, H→E 20, E→G 20, G→A 30 | 20 | 0, 0, 0, 0, 10 |

| Anggota | Masuk awal | Keluar awal | Batas | Masuk akhir | Keluar akhir | Neto awal = akhir |
|---|---:|---:|---:|---:|---:|---:|
| A | 105 | 90 | 90 | 15 | 0 | +15 |
| B | 80 | 80 | 70 | 10 | 10 | 0 |
| C | 60 | 60 | 60 | 0 | 0 | 0 |
| D | 85 | 80 | 70 | 15 | 10 | +5 |
| E | 60 | 60 | 60 | 0 | 0 | 0 |
| F | 30 | 45 | 30 | 0 | 15 | −15 |
| G | 20 | 30 | 20 | 0 | 10 | −10 |
| H | 60 | 55 | 50 | 10 | 5 | +5 |
| Total | 500 | 500 | 450 | 50 | 50 | 0 |

**Hasil referensi dari perhitungan lokal.** Ada 16 siklus sederhana dan 1.277 prefiks layak termasuk prefiks kosong untuk aturan delta maksimum. Dua strategi berikut sengaja berbeda.

| Solver | Rencana berurutan | Bruto yang berkurang | Sisa |
|---|---|---:|---:|
| Cepat | A–E–D–B–A × 40, A–C–H–A × 20 | 160 + 60 = 220 | 280 |
| Tiga Langkah | A–C–H–E–G–A × 20, A–E–D–C–B–A × 40, A–F–D–B–H–A × 30 | 100 + 200 + 150 = 450 | 50 |

Pemenang mengurangi 230 unit lebih banyak. 450 adalah optimum terbukti untuk buku dan cap ini karena setiap unit pengurangan menghabiskan satu unit cap pengutang, sementara total cap hanya 450. Kenaikan ini tidak boleh diproyeksikan sebagai penghematan pasar. Angka 90% mengacu pada pengurangan nilai bruto fixture. Sisa 50 tetap tercatat, tanpa instruksi pembayaran.

## 08 · Scaffolding di HP dan Linux

Gunakan HP untuk edit, git, memicu CI dan membaca artefak. Jalankan langkah Rust di runner Linux atau shell Linux pengembangan. Jika CLI belum tersedia di HP, tidak perlu memasang toolchain Android. Buat repo publik kosong, lalu buat workflow awal dari editor web atau Termux. Untuk bootstrap, jalankan init di direktori sementara runner dan salin berkas scaffold dari artefak ke repo. Workflow tidak perlu hak menulis ke branch. Setelah bootstrap, CI menguji isi clone tanpa meregenerasi kode.

### A. Siapkan toolchain dan catat versi

```bash
rustup update stable
rustup target add wasm32v1-none --toolchain stable
rustup component add rustfmt clippy --toolchain stable
rustc --version
cargo --version
node --version
npm --version
npm view @stellar/stellar-sdk@17.4.0 version engines
stellar --version
```

Jika CLI belum tersedia, gunakan binary Linux rilis resmi 30.0.1 yang diperiksa sesuai platform atau jalur Cargo berikut. Verifikasi keberadaan rilis sebelum pin. Cache build registri Cargo untuk mempercepat iterasi. Jangan cache direktori kunci.

```bash
cargo install --locked stellar-cli --version 30.0.1
stellar --version
stellar contract init --help
stellar network settings --help
```

**Checkpoint A** — ketiga tool Rust, Node dan Stellar hidup, target terpasang. Tentukan patch Rust/Node final dari run hijau lalu isi rust-toolchain.toml dan konfigurasi CI.

### B. Inisialisasi sekali pada path baru

```bash
stellar contract init kliring --name kliring
cd kliring
git init
mkdir -p .github/workflows tools fixtures solver docs evidence/gate evidence/final web
npm init -y
npm pkg set type=module
npm install --save-exact @stellar/stellar-sdk@17.4.0
cargo metadata --format-version 1 --no-deps
```

Salin KLIRING-fixture.json ke fixtures/. Pastikan scaffold menghasilkan paket kliring. Sesuaikan path apabila keluaran CLI berbeda. Set crate-type cdylib dan release overflow-checks = true. Pertahankan profil optimisasi dari template. Pakai soroban-sdk versi yang sama pada dependencies dan dev-dependencies, fitur testutils hanya pada dev. Buat .gitignore sebelum menggunakan identitas. Commit kedua lockfile setelah resolusi.

**Checkpoint B** — contoh bawaan lolos tes sebelum diedit. Lalu ganti isi contoh dengan types.rs, kernel.rs dan lib.rs dalam urutan itu. Pertahankan hanya satu kontrak. Tulis test.rs dan properties.rs bersamaan dengan kernel.

### C. Uji lokal dan ukur Wasm

```bash
cargo generate-lockfile
cargo fmt --all -- --check
cargo test --locked -p kliring
stellar contract build
WASM=target/wasm32v1-none/release/kliring.wasm
test -s "$WASM"
wc -c "$WASM"
sha256sum "$WASM"
stellar contract info interface --wasm "$WASM"
cargo test --locked -p kliring meter_apply -- --nocapture
```

Generate lockfile hanya pada bootstrap atau perubahan dependency yang disengaja. Untuk CI rutin cukup npm ci dan cargo test --locked. Jika meter memakai pembacaan Wasm saat runtime, jadikan tes tersebut ignored pada pengujian pertama dan gunakan perintah terakhir dengan --ignored --nocapture setelah build. Alternatif paling sederhana, jalankan build terlebih dahulu sebelum semua test dan baca Wasm dari path yang diketahui saat runtime. Jangan membuat include_bytes yang memaksa Wasm ada sebelum bootstrap.

**Checkpoint C** — test kernel dan properti lulus. Meter mendaftar bytes Wasm yang sama dengan yang akan di-deploy. Panggil env.cost_estimate().resources() segera setelah apply dan sebelum getter lain. Simpan instructions, mem_bytes, disk_read_entries, memory_read_entries, write_entries, disk_read_bytes, write_bytes dan contract_events_size_bytes. Jangan memakai reset_default atau disable_resource_limits untuk meluluskan gerbang. Host test native saja akan melewatkan biaya VM.

### D. Baca pengaturan aktual Testnet

```bash
export RPC_URL=https://soroban-testnet.stellar.org
export NETWORK_PASSPHRASE='Test SDF Network ; September 2015'
mkdir -p evidence/gate
date -u +%FT%TZ > evidence/gate/observed-at.txt
stellar network settings --internal --output json-formatted \
  --rpc-url "$RPC_URL" --network-passphrase "$NETWORK_PASSPHRASE" \
  > evidence/gate/settings.json
curl -fsS "$RPC_URL" -H 'Content-Type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"getNetwork"}' \
  > evidence/gate/network.json
curl -fsS "$RPC_URL" -H 'Content-Type: application/json' \
  --data '{"jsonrpc":"2.0","id":2,"method":"getLatestLedger"}' \
  > evidence/gate/ledger.json
```

Periksa respons JSON-RPC tidak memuat error meskipun HTTP 200. Periksa protokol dan passphrase sebelum menandatangani. Jika CLI versi terpasang memiliki perbedaan opsi, gunakan --help dan dokumentasikan pemetaan. [Lab Network Limits](https://lab.stellar.org/network-limits) juga menyediakan tampilan Testnet. Simpan nilai per transaksi, bukan hanya per ledger.

### E. Deployment dan identitas

Pola manual untuk smoke test di Linux, gunakan hanya identitas Testnet baru.

```bash
stellar keys generate klir-deploy --network testnet --fund
REGISTRAR=$(stellar keys address klir-deploy)
WASM=target/wasm32v1-none/release/kliring.wasm
stellar contract deploy --wasm "$WASM" --source-account klir-deploy \
  --network testnet --alias klir-smoke -- --registrar "$REGISTRAR"
stellar contract invoke --id klir-smoke --network testnet \
  --source-account klir-deploy -- --help
stellar contract info hash --id klir-smoke --network testnet
```

Contoh manual menetapkan deployer sebagai registrar untuk menguji konstruktor. **Untuk gate otomatis, gunakan instance baru dan tetapkan REGISTRAR ke public key A yang dibuat driver.** Jalur gate tidak boleh mencoba menandatangani sebagai registrar smoke. Pilih satu jalur per run. Bandingkan hash Wasm jaringan dengan Wasm yang diukur. Jika optimisasi deployment mengubah byte, bekukan artifact yang diunggah, periksa opsi --optimize=false pada CLI dan ukur kembali artefak yang benar.

Driver gate.mjs dijalankan dalam satu proses. Buat A–H serta S1 dan S2 dengan Keypair.random() di memori. A juga registrar. Danai A via Friendbot. A dapat membuat sembilan akun lain melalui satu transaksi Classic createAccount dalam setup dengan alokasi Testnet yang mencukupi reserve dan fee. Alternatifnya, danai akun demo secara berurutan via faucet sesuai batas layanan. Gunakan akun CLI klir-deploy yang terpisah untuk deploy dengan constructor registrar=A. Hanya alamat publik diteruskan ke CLI. Jangan menyalin secret CLI ke JS. Batasi ke jaringan Testnet, jangan mencetak seed/kunci, jangan upload home directory runner.

**Checkpoint E** — 8 anggota dan 2 solver punya alamat berbeda, sumber dana uji tersedia, instance dan hash Wasm tercatat. Kirim register_book atas nama A. Setelah SUCCESS, baca snapshot, bandingkan input lengkap dan simpan book_hash. Delapan persetujuan harus dikirim dengan akun masing-masing.

### F. Urutan runner yang harus dibuat

Nama perintah npm berikut **target implementasi**, belum tersedia dari npm init. Definisikan di package.json menggunakan npm pkg set atau editor. Jalankan dari root.

```bash
npm pkg set 'scripts.gate=node tools/gate.mjs --mode gate'
npm pkg set 'scripts.live=node tools/gate.mjs --mode live'
npm pkg set 'scripts.audit=node tools/audit.mjs'
npm pkg set 'scripts.test=node --test solver/solver.test.mjs'
npm pkg set 'scripts.demo=node tools/serve.mjs'
npm run gate
npm run audit -- evidence/gate
```

1. Gate memakai dua plan acuan. Live memakai dua strategi nyata dan instance baru. Dalam kedua mode driver harus melakukan transaksi sungguhan. Semua saldo awal berasal dari buku.
2. Ambil waktu ledger terbaru. Contoh gate, grant_end = t + 600 detik, bid_end = t + 720, apply_end = t + 1.800. Set timeout workflow minimal 40 menit termasuk build. Sesuaikan sebelum register bila perlu. Jika waktu tidak cukup, buat instance baru sebelum gerbang. Tidak ada perubahan cutoff sesudah grant.
3. Kirim delapan grant. Tiap transaksi tunggu konfirmasi. Baca kembali alamat, status, book_hash dan cap. Kirim offer S1 dahulu, tunggu SUCCESS dan event 220. Kirim offer S2, bandingkan bid_id, rencana penuh dan event 450. Saldo dan used masih sama.
4. Pantau timestamp ledger sampai bid_end. Simulasikan apply terbaru setelah cutoff. Catat snapshot, simulasi dan resources. Rakit dan tandatangani satu invokasi dengan source yang bebas, misalnya S1 agar terlihat eksekutor tidak bisa mengubah pemenang. Kirim. Poll hasil dan simpan seluruh bukti.
5. Baca ulang sisa dan status. Simulasikan apply ulang sebagai transaksi baru, harus ditolak. Jalankan audit terpisah. Kegagalan simulasi tidak punya hash final. Jangan menandainya sebagai transaksi yang masuk ledger.
6. Setelah gerbang hijau, implementasikan solver, tes dan UI. Jalankan npm test, npm run live, npm run audit -- evidence/final, npm run demo. serve.mjs menyajikan web/, solver/, fixture, serta bukti publik yang diizinkan melalui localhost. Jangan melayani file rahasia.

## 09 · Resource, RPC dan bukti

Angka acuan dari [Resource Limits & Fees](https://developers.stellar.org/docs/networks/resource-limits-fees) dan [Fit your contract](https://developers.stellar.org/docs/build/guides/fees/resource-limits). Snapshot Testnet dokumentasi 13 November 2026 di ledger 5.706.296. Angka ini belum menjadi hasil pengukuran gate.

| Metrik | Acuan protokol 30 | Sumber perbandingan yang perlu disimpan |
|---|---:|---|
| CPU | 400.000.000 instruksi | Deklarasi transaksi hasil simulasi, metering Wasm, hasil eksekusi |
| Memori | 41.943.040 B | mem_bytes pada host Wasm, metrik RPC jika tersedia |
| Footprint | 400 entri | XDR readOnly dan readWrite, cek tambahan dari metering |
| Baca disk | 200 entri, 200.000 B | Meter, resource declaration dan data restore |
| Tulis | 200 entri, 132.096 B | readWrite, write_bytes, deklarasi |
| Ukuran transaksi | 132.096 B | Ukur byte XDR envelope final sesudah tanda tangan, cek pula fee bump jika ada |
| Event + return | 16.384 B | Jumlah byte XDR seluruh contract events dan return, tanpa diagnostic events |
| Key data | 250 B | XDR key aktual |
| Entry data | 65.536 B | Ukuran entry instance terserialisasi |
| Kode Wasm | 131.072 B | Byte artefak yang benar-benar terpasang |

Pakai tabel hasil dengan kolom limit aktual, metrik Wasm, deklarasi simulasi, ukuran final atau hasil RPC, sumber dan status. Jangan menjumlahkan mentah metrik disk, memory reads dan footprint jika artinya berbeda. Deklarasi resource pada transaksi menjadi batas eksekusinya sendiri. Bandingkan pula offer terbesar, grant terakhir dan register_book. Alarm 80% memicu optimisasi sebelum gate. Prioritas pemotongan berupa event, return, duplikasi struktur dan jumlah operasi host. Jangan menghilangkan validasi otorisasi atau konservasi.

### Cara kerja tools/rpc.mjs

- Gunakan satu builder transaksi dengan alamat contract, network passphrase yang sudah dicocokkan, satu operasi pemanggilan, source yang benar, sequence terbaru dan time bounds pendek. Encode persis menurut ABI. Uji satu round-trip tipe Vec, struct, Address, BytesN dan i128 sebelum menulis semua fungsi.
- Urutan standar adalah simulateTransaction, periksa error atau restore, assemble memakai transactionData dan fee simulasi, sign, sendTransaction, getTransaction sampai SUCCESS atau FAILED. Gunakan protokol resmi untuk auth. Pada demo source sama dengan aktor yang perlu require_auth. Jangan membuat otorisasi tiruan bila ada tanda tangan tambahan yang diminta.
- PENDING dan DUPLICATE perlu polling hash yang sama. NOT_FOUND sementara perlu retry terbatas. Pada timeout, cari hash sebelum membuat transaksi baru. Jika ledger berubah, ambil state dan sequence lagi, periksa status putaran, baru simulasikan ulang. Jangan menyimpulkan gagal hanya dari putusnya koneksi.
- Jika ada restore, lakukan terpisah sebelum run pengukuran baru dan simpan jejaknya. Gate menilai satu transaksi apply. Jangan mengubah dua atau tiga transaksi netting menjadi satu klaim atomik.
- TTL penyimpanan berbeda dari cutoff mandat. Minimum instance/persistent Testnet dalam snapshot adalah 120.960 ledger, kira-kira 7 hari. Periksa instance dan kode secara terpisah. Target 518.400 ledger atau sekitar 30 hari jika masih dalam maksimum aktual dan dana uji cukup. Periksa kembali sesudah extend. Deploy ulang dan ambil bukti baru pada 26–27 Desember agar submission memakai build final.

```bash
stellar contract info hash --id "$CID" --network testnet
stellar contract extend --id "$CID" --ledgers-to-extend 518400 \
  --source-account klir-deploy --network testnet
stellar contract extend --wasm-hash "$WASM_HASH" --ledgers-to-extend 518400 \
  --source-account klir-deploy --network testnet
```

Isi CID dan WASM_HASH dengan hasil run aktual. Jangan mencampur alias smoke dengan instance gate. Jika memakai key persistent tambahan, extend key itu juga. Lihat [panduan TTL](https://developers.stellar.org/docs/build/guides/archival/keep-data-alive).

### Bukti yang harus disimpan pada setiap run

| File di evidence/gate atau evidence/final | Isi minimum |
|---|---|
| manifest.json | Waktu UTC dan WIB, mode gate/live, commit kode, versi, endpoint publik, protocol, ledger, ID kontrak, hash Wasm, alamat uji, book_hash, semua cutoff |
| settings.json, network.json, ledger.json, observed-at.txt | Konfigurasi mentah yang dibaca saat run |
| transactions.json | Label, source publik, hash, status, ledger dan tautan untuk deploy, register, 8 grant, tiap offer dan apply |
| before.json, after.json | Buku berurutan, seluruh cap dan used, bid terbaik, sisa, fase dan posisi tiap akun |
| bids.json | Input, strategi atau label fixture, skor, plan, solver, cutoff pencarian, waktu proses |
| apply-sim.json, apply-final.json | Hasil simulasi dan respons getTransaction, termasuk envelopeXdr, resultXdr, resultMetaXdr yang tersedia |
| resources.json | Tabel limit dibanding pemakaian dan deklarasi, ukuran Wasm, envelope, event + return |
| property.txt, wasm-meter.txt | Seed, jumlah kasus, kegagalan, regresi, ukuran dan commit |
| negatives.json | Error duplikat, revoked, expired, invalid cycle. Tandai sumber unit/simulation/ledger |
| audit.json | Perbandingan per edge, per anggota, skor, hasil verifikasi dan status final |
| SHA256SUMS | Hash file bukti publik untuk mendeteksi perubahan setelah run |

Jangan hanya menyimpan tautan explorer. RPC memiliki retensi terbatas, Testnet bisa direset. Simpan XDR publik yang sudah final, snapshot dan petunjuk menjalankan ulang. Jangan menyimpan secret, mnemonic, berkas identitas, header API privat atau envelope berisi otorisasi yang belum terpakai.

Audit harus menghitung neto dari edge mentah secara terpisah dari kernel solver. Decode envelope, pastikan contract ID tepat, satu operasi memanggil apply_cycle, ID bid cocok, argumen tidak berisi saldo pengganti, status SUCCESS, event dan perubahan state cocok. Periksa tidak ada transfer pokok atau token-call, abaikan fee jaringan dan setup akun saat menilai klaim ini. Bandingkan before dan after dengan metadata transaksi serta snapshot aktual. Beri status belum terverifikasi bila sumber hilang.

## 10 · Matriks pengujian

| Lapisan | Kasus utama | Harus terbukti |
|---|---|---|
| Registrasi | Duplikasi alamat atau arah, self-loop, indeks luar, nominal nol atau negatif, 16 edge, waktu salah, register ulang | Ditolak, buku tidak berubah |
| Mandat | Auth kosong, aktor salah, hash salah, grant ganda, 7/8, pencabutan setelah ada bid | Tidak ada kliring, tidak ada penggantian pemilik. Tes auth positif dengan mock_auths terarah dan cek env.auths, juga tes negatif tanpa mock_all_auths |
| Siklus | Panjang 2, 3, 5, 6, nol atau empat siklus, ulang simpul, arah terbalik, edge penutup hilang, delta 0 atau negatif | Hanya siklus sederhana 3–5 yang lengkap dan bernilai positif lolos |
| Tumpang tindih | Dua siklus berbagi edge. Misal ABC dan ABD berbagi A→B 7. Delta 4 dan 4 harus gagal, 4 dan 3 boleh bila edge lain dan cap cukup | Uji saldo dan kuota kumulatif, tidak dihitung dari awal setiap siklus |
| Kompetisi | 220 lalu 450, urutan dibalik, skor sama, score palsu, hash pemenang lama, late offer | Tidak ada score input. Hasil tertinggi sah menang. Bid kalah tidak mengubah saldo |
| Waktu | t−1, t, t+1 pada grant_end, bid_end, apply_end. Grant tepat waktu lalu revoke sewaktu bidding dan executable | Fase konsisten tanpa ketergantungan cron. Revoke lebih dahulu menggagalkan apply, apply lebih dahulu final |
| Atomisitas | Kernel menolak langkah ketiga setelah dua langkah sah. offer salah dan apply dengan bid kedaluwarsa atau dicabut | Snapshot semantik identik sebelum dan sesudah invokasi gagal. Dalam tes internal boleh menyuntik state rusak lokal untuk menguji revalidasi apply, jangan sediakan backdoor deploy |
| Replay | Panggil kembali apply dengan sequence baru, grant lama di instance baru, ubah urutan nominal atau alamat | Tidak ada pengurangan kedua dan hash lintas instance berbeda |
| Angka | 1, cap habis persis, batas desain, lebih dari batas, overflow saat penjumlahan jika input rusak | Error eksplisit, tanpa nilai negatif, wrap, pembulatan atau float |
| Property | Bangun kasus valid dari siklus dulu, tambahkan slack edge dan slack cap, sisipkan edge luar, acak label dan urutan | N tiap peserta sama, G turun tepat Σkδ, setiap sisa ≤ awal, used ≤ cap, tidak ada edge baru |
| Property negatif | Hapus edge penutup yang dipakai, kurangi cap di bawah pemakaian, duplikasi simpul, nolkan delta. Pastikan mutasi benar-benar invalid | Ditolak, tanpa perubahan state |
| Solver | Fixture, graf asiklik, beberapa siklus, cap kecil, waktu habis, anggaran eksplorasi habis | 16 siklus, 220 dan 450 pada fixture, graf asiklik memberi NoPlan, cutoff dilaporkan |
| Testnet | Satu instance utama sukses. Instance terpisah untuk pencabutan dan expiry jika waktu cukup | Bukti utama wajib sebelum gate. Simpan hasil pengujian negatif tanpa mengklaim simulasi sebagai transaksi |

Gunakan seed tetap, misalnya 20261221. Simpan kasus terkecil yang gagal menjadi fixture regresi. Pembanding menghitung selisih per edge langsung dan penjumlahan per anggota sendiri, tidak memanggil evaluasi yang sedang diuji. Pengujian Rust terhadap fungsi murni tidak menggantikan tes host Soroban, otorisasi atau invokasi Wasm di jaringan.

### CI dari HP

- ci.yml pada push dan pull_request, permission contents read. Checkout, setup Rust dan Node yang dipin, install CLI bila diperlukan, npm ci, format, build Wasm, test Rust locked, ukur Wasm, jalankan test solver setelah dibuat. CI fork tidak memegang kunci dan tidak melakukan deployment.
- gate.yml hanya workflow_dispatch dari commit yang diperiksa. Buat akun uji sementara, jalankan setup sampai audit dalam satu job, simpan bukti yang diizinkan meskipun ada kegagalan, terapkan timeout dan concurrency agar tidak terjadi dua run pada slot yang sama. Jangan cache identitas, jangan aktifkan debug shell saat signing.
- pages.yml opsional setelah hijau. Salin hanya web, modul solver, fixture dan bukti publik ke folder statis. Gunakan path relatif terhadap subdirektori repo. Sediakan REPLAY yang berfungsi tanpa faucet dan LIVE melalui driver yang dapat dijalankan ulang. Pengunjung tidak perlu memberi seed phrase.

## 11 · Jadwal keputusan WIB

| Hari | Pekerjaan berurutan | Hasil wajib |
|---|---|---|
| Senin 21 Des | Bekukan ABI dan fixture. Scaffold, CI, network settings, compile dan deploy smoke. Selesaikan kernel dasar | Hash deploy smoke, hasil perhitungan 8 anggota, entrypoint dapat dipanggil |
| Selasa 22 Des | Registrasi, grant, revoke, offer, apply, property test, meter Wasm, adapter SDK | Jalankan alur 3 × 5 pertama malam ini. Simpan kegagalan beserta penyebab |
| Rabu 23 Des | Pagi perbaiki auth dan resource. 15.00 run penuh, 19.00 run cadangan, 22.00 audit, 23.30 catat keputusan | **23.59 berhenti.** Semua gate lulus atau pindah penuh ke MENDUA |
| Kamis 24 Des | Jika GO, DFS dan dua strategi murni dari snapshot, uji silang dengan hasil referensi | Tidak ada expected di data masukan solver, kedua skor terulang |
| Jumat 25 Des | Dashboard mobile, delapan node, cap, kartu dua bid, tombol verifikasi dan tabel residu | Juri dapat melihat siapa menang, mengapa, dan dampaknya untuk tiap peserta |
| Sabtu 26 Des | Run live independen, revoke, expired, cek TTL dan replay. Uji tampilan HP | Hash, XDR, 8/8 neto, 15 edge dan demonstrasi penolakan |
| Minggu 27 Des | Bekukan commit kode, deploy final, ukur ulang, audit, README Inggris, fresh clone dan video | Rilis kandidat bisa direproduksi tanpa secret milik pembuat. Arsipkan bukti |
| Senin 28 Des | 10.00 uji dari clone kosong. 15.00 cek link tanpa login. 18.00 isi formulir. 20.00 submit dan cek status | Bukti penerimaan DoraHacks, URL build, commit dan tangkapan layar |
| Selasa 29 Des | Buffer bila platform mengizinkan. Pertahankan demo tetap hidup | Tidak menambah fitur yang mengubah spesifikasi |

**Jika NO-GO.** Mulai 24 Des gunakan repo dan ruang kerja MENDUA terpisah. 24 deposit/refund, 25 dua bukti dan kompensasi, 26 Testnet dan UI, 27 tes dan video, 28 submit. Tidak ada rework KLIRING. Simulasi offline MENDUA tidak dianggap deployment. Jangan menyatakan kedua proyek selesai bila tidak ada bukti.

### Risiko berurutan

| Risiko | Respons |
|---|---|
| Netting sudah ada di Stellar | Tampilkan dua strategi, pergantian best yang diverifikasi dan 8/8 posisi neto. Hindari klaim pertama di dunia |
| Angka resource tampak aman karena hanya diuji native | Meter compiled Wasm, bandingkan live settings dan kirim transaksi nyata. Kecilkan event dan getter lebih dahulu |
| Otorisasi 8 pihak serentak | Kumpulkan delapan grant terpisah, bekukan buku, tidak ada approval tersembunyi |
| Izin lama dipakai untuk buku lain | Hash terikat kontrak dan jaringan, cap terbatas, satu instance sekali pakai, terminal final |
| Pencabutan mematikan satu putaran | Kompromi sengaja. Jangan memilih subset di belakang pengguna. Run baru memerlukan persetujuan baru |
| Penyalinan penawaran publik, spam atau persaingan tidak adil | Skor sama tidak mengganti pemimpin. Akui risiko urutan ledger dan penyalinan sebelum inklusi. Tidak ada reward uang dalam MVP |
| Pencarian eksponensial | Batas 5 simpul, 3 siklus, 15 edge, jumlah prefiks dan evaluasi. Kontrak tidak menjalankan DFS |
| Jaringan, faucet atau CI melambat | Run pertama 22 Des, gunakan kembali akun uji di dalam job, simpan log terfilter. Tidak ada perpanjangan waktu otomatis |
| Bukti arsip sulit diperiksa | Snapshot dan XDR mentah, periksa TTL data dan code, deploy final mendekati submit |
| Kewajiban palsu, privasi dan duplikasi lintas buku | Data sintetis, persetujuan semua pihak dan pembatasan eksplisit. Jangan mengklaim validasi piutang dunia nyata |

## 12 · Submission dan pitch

**Judul usulan** — KLIRING · Rival Solvers for Cashless Cycle Clearing on Stellar.

> Eight businesses approve one book of obligations. Two rival solvers propose different ways to reduce it. Soroban independently checks each plan and applies the best valid bid in one transaction. In our synthetic fixture, the better plan cuts gross obligations from 500 to 50 while preserving all eight net positions. No principal moves.

Gunakan kalimat present tense mengenai Testnet hanya setelah run final membuktikannya. Bedakan skor fixture dari hasil eksperimen bisnis sungguhan.

### Demo 60 detik

| Detik | Tampilan dan narasi |
|---|---|
| 00–07 | Delapan usaha, 500 unit kewajiban. Tampilkan saldo bersih dan batas |
| 07–15 | Tunjukkan buku yang dibekukan dan delapan persetujuan on-chain |
| 15–26 | Solver pertama mencetak 220. Solver kedua mencapai 450. Buka alasan skornya |
| 26–39 | Perlihatkan ketiga siklus, hash pemenang, satu panggilan apply_cycle dan hasil SUCCESS |
| 39–51 | Bruto menjadi 50. Tampilkan delapan selisih neto sama dengan nol, lima saldo tersisa |
| 51–60 | Percobaan apply ulang ditolak. Tampilkan tautan bukti, contract ID dan repo |

Potong waktu tunggu dengan label rekaman, jangan membuat countdown palsu. Video opsional. Dashboard dan README harus dapat berdiri sendiri.

### Checklist rilis

- [ ] Satu submission DoraHacks dengan satu akun peserta. Akun A–H dan dua solver adalah identitas teknis Testnet saja.
- [ ] Kode lengkap pada repo publik, README jelas siapa pengguna dan masalahnya, lisensi, atribusi, tanggal serta bagian yang dibuat selama kompetisi.
- [ ] How to run berisi prasyarat, versi persis, npm ci dan npm run demo, path Testnet terpisah, semua variabel lingkungan publik, perintah uji serta waktu tunggu.
- [ ] Cantumkan contract ID Testnet final, hash deployment, dua transaksi bid, satu hash apply utama, ledger, hash Wasm, commit sumber, tautan explorer dan bukti cadangan.
- [ ] Tampilkan angka 220 dan 450 hanya bila direproduksi, 500 → 50, neto 8/8, residual dan cap, satu transaksi untuk apply, setup terpisah.
- [ ] Jelaskan keterbatasan. Data sintetis, seluruh kunci uji dikendalikan runner demo, identitas usaha belum diverifikasi, ledger publik, biaya jaringan tetap ada, tidak ada penegakan hukum atau reward solver.
- [ ] Tes fresh clone dan akses publik tanpa login. Video opsional bebas seed, API key dan data pribadi. Audit isi artifact dan riwayat Git.
- [ ] Konfirmasi status submitted dan URL di DoraHacks pada 28 Desember 20.00 WIB. Hanya perubahan yang diperlukan setelah itu. Repo saat deadline menjadi bahan penilaian.

### Pembanding dan sumber primer

- [Nodus](https://github.com/mansep12/nodus) mendokumentasikan netting melingkar antar-UKM dan settlement atomik di Stellar. [Cycles Prime](https://cycles.money/prime) mengurangi kewajiban tanpa memindahkan aset dan mempertahankan posisi neto. Klaim pembeda KLIRING berfokus pada penawaran rival, cap, bukti dan pemilihan rencana terbaik yang diajukan. Tidak ada klaim superioritas universal.
- [Details](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) · [Rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules) · [Ideas](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/ideas) · [Resources](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources). Bobot 30 produk, 25 inovasi, 25 kecocokan pasar, 20 mutu kode. Tiebreak produk berjalan.
- [CLI](https://developers.stellar.org/docs/tools/cli/stellar-cli) · [Hello World dan workspace](https://developers.stellar.org/docs/build/smart-contracts/getting-started/hello-world) · [Deploy](https://developers.stellar.org/docs/build/smart-contracts/getting-started/deploy-to-testnet).
- [Operasi dan atomisitas](https://developers.stellar.org/docs/learn/fundamentals/transactions/operations-and-transactions) · [Otorisasi](https://developers.stellar.org/docs/learn/fundamentals/contract-development/authorization) · [Test host](https://developers.stellar.org/docs/build/guides/testing/test-environment).
- [Simulasi RPC](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/simulateTransaction) · [Pengiriman](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/sendTransaction) · [Hasil transaksi](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getTransaction).
