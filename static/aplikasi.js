const $ = (id) => document.getElementById(id);
const pita = { Paracetamol: $('pita-paracetamol'), Antasida: $('pita-antasida') };
const gambar = Object.fromEntries(['paracetamol', 'antasida'].map((n) => [n, document.querySelector(`.contoh img[src*="${n}"]`).src]));
const komputer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const ARAHAN = 'Foto satu tablet tepat di tengah. Latar terbaik adalah kertas putih. Latar polos lain juga bisa, tapi hindari yang bermotif seperti meja kayu.'
  + (komputer ? ' File foto juga bisa diseret ke halaman ini.' : '');
const BATAS_KIRIM = 4_000_000;
let foto = null;
let siaran = null;
let urutan = 0;

document.body.style.setProperty('--perbesar', 1 / Number(document.body.dataset.crop));

function persen(nilai) {
  return Math.min(99.9, nilai * 100).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
}

function status(nama) {
  document.body.dataset.status = nama;
  if (nama !== 'hasil') {
    $('panel').style.removeProperty('--bagi');
    Object.values(pita).forEach((el) => {
      el.classList.remove('kalah');
      el.querySelector('.nilai').textContent = '';
    });
  }
  $('hasil').hidden = nama !== 'hasil' && nama !== 'ditolak';
  if (nama !== 'kamera') tutupKamera();
  $('jepret').hidden = $('batal').hidden = nama !== 'kamera';
  $('jepret').disabled = true;
  $('periksa').hidden = nama !== 'foto' && nama !== 'proses';
  $('periksa').disabled = nama === 'proses';
  $('periksa').textContent = nama === 'proses' ? 'Sedang memeriksa…' : 'Periksa tablet';
}

function arahkan(teks, gagal = false) {
  $('arahan').textContent = teks;
  $('arahan').classList.toggle('gagal', gagal);
}

function pilihFoto(e) {
  const berkas = e.target.files[0];
  e.target.value = '';
  pakaiFoto(berkas);
}

function pakaiFoto(berkas) {
  if (!berkas || document.body.dataset.status === 'proses') return;
  foto = berkas;
  URL.revokeObjectURL($('pratinjau').src);
  $('pratinjau').src = URL.createObjectURL(berkas);
}

$('pratinjau').addEventListener('load', () => {
  status('foto');
  arahkan('Pastikan tablet terlihat utuh dan tajam. Jika belum, ganti dengan foto yang tabletnya tepat di tengah.');
  $('panel').scrollIntoView({ block: 'nearest' });
});

$('pratinjau').addEventListener('error', () => {
  foto = null;
  status('awal');
  arahkan('Foto tidak bisa dibaca. Pakai foto JPG atau PNG.', true);
});

function tutupKamera() {
  urutan += 1;
  if (siaran) siaran.getTracks().forEach((t) => t.stop());
  siaran = null;
  $('siaran').srcObject = null;
  $('pilihan').hidden = true;
}

function pesanKamera(e) {
  if (e.name === 'NotAllowedError') return 'Izin kamera belum diberikan. Izinkan kamera lewat ikon di samping alamat website, lalu coba lagi.';
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return 'Kamera tidak ditemukan. Sambungkan kamera, atau pilih file foto.';
  if (e.name === 'NotReadableError') return 'Kamera sedang dipakai aplikasi lain. Tutup aplikasi itu, lalu coba lagi.';
  return 'Kamera tidak bisa dibuka di browser ini. Pilih file foto sebagai gantinya.';
}

async function bukaKamera(id) {
  tutupKamera();
  status('kamera');
  const milikku = urutan;
  arahkan('Izinkan akses kamera jika browser memintanya.');
  try {
    const video = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    if (id) video.deviceId = { exact: id };
    const aliran = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    if (milikku !== urutan) {
      aliran.getTracks().forEach((t) => t.stop());
      return;
    }
    siaran = aliran;
    $('siaran').srcObject = aliran;
    await $('siaran').play();
    const kamera = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    if (milikku !== urutan) return;
    const aktif = aliran.getVideoTracks()[0].getSettings().deviceId;
    $('daftar-kamera').replaceChildren(...kamera.map((d, i) => new Option(d.label || `Kamera ${i + 1}`, d.deviceId, false, d.deviceId === aktif)));
    $('pilihan').hidden = kamera.length < 2;
    $('jepret').disabled = false;
    arahkan('Dekatkan tablet ke kamera sampai terlihat jelas di tengah. Kalau buram, mundurkan sedikit, lalu tekan Jepret.');
  } catch (e) {
    if (milikku !== urutan) return;
    status('awal');
    arahkan(pesanKamera(e), true);
  }
}

function jepret() {
  const video = $('siaran');
  const kanvas = document.createElement('canvas');
  kanvas.width = video.videoWidth;
  kanvas.height = video.videoHeight;
  kanvas.getContext('2d').drawImage(video, 0, 0);
  $('jepret').disabled = true;
  kanvas.toBlob((b) => pakaiFoto(new File([b], 'kamera.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.95);
}

function tampilHasil(data) {
  const p = data.hasil === 'Paracetamol' ? data.keyakinan : 1 - data.keyakinan;
  status('hasil');
  const kalah = data.hasil === 'Paracetamol' ? 'Antasida' : 'Paracetamol';
  $('panel').style.setProperty('--bagi', Math.min(82, Math.max(18, p * 100)));
  pita[kalah].classList.add('kalah');
  pita.Paracetamol.querySelector('.nilai').textContent = persen(p);
  pita.Antasida.querySelector('.nilai').textContent = persen(1 - p);
  $('hasil').className = 'hasil ' + data.hasil;
  $('hasil').textContent = data.hasil;
  arahkan(`Tingkat keyakinan model ${persen(data.keyakinan)}.` + (data.yakin ? '' : ' Hasil ini belum cukup kuat. Coba foto lagi supaya lebih pasti.'));
  $('panel').scrollIntoView({ block: 'nearest' });
}

function tampilDitolak(data) {
  status('ditolak');
  $('hasil').className = 'hasil ditolak';
  $('hasil').textContent = data.judul;
  arahkan(data.pesan);
  $('panel').scrollIntoView({ block: 'nearest' });
}

async function kecilkan(berkas) {
  if (berkas.size <= BATAS_KIRIM) return berkas;
  const gambar = $('pratinjau');
  const { naturalWidth: w, naturalHeight: h } = gambar;
  const penuh = Math.min(1, Math.sqrt(16_000_000 / (w * h)));
  const kanvas = document.createElement('canvas');
  for (const [skala, mutu] of [[penuh, 0.92], [penuh, 0.85], [penuh * 0.7, 0.85], [penuh * 0.5, 0.8]]) {
    kanvas.width = Math.round(w * skala);
    kanvas.height = Math.round(h * skala);
    const kuas = kanvas.getContext('2d');
    kuas.imageSmoothingQuality = 'high';
    kuas.drawImage(gambar, 0, 0, kanvas.width, kanvas.height);
    const hasil = await new Promise((selesai) => kanvas.toBlob(selesai, 'image/jpeg', mutu));
    if (hasil && hasil.size <= BATAS_KIRIM) return hasil;
  }
  throw new Error('Foto terlalu besar. Pilih foto yang lebih kecil.');
}

async function periksa() {
  status('proses');
  arahkan('Model sedang memeriksa foto.');
  try {
    const kirim = new FormData();
    kirim.append('foto', await kecilkan(foto), 'foto.jpg');
    const balasan = await fetch('/prediksi', { method: 'POST', body: kirim });
    const data = await balasan.json();
    if (!balasan.ok) throw new Error(data.pesan);
    if (!data.dikenali) {
      tampilDitolak(data);
      return;
    }
    tampilHasil(data);
    muatRiwayat();
  } catch (e) {
    const jaringan = e instanceof TypeError || e instanceof SyntaxError;
    status('foto');
    arahkan(jaringan ? 'Server belum menjawab. Cek koneksi internet, tunggu sebentar, lalu tekan Periksa tablet lagi.' : e.message, true);
  }
}

function buat(tag, kelas, teks = '') {
  const el = document.createElement(tag);
  if (kelas) el.className = kelas;
  el.textContent = teks;
  return el;
}

function baris(r) {
  const li = buat('li', r.hasil);
  const img = buat('img');
  const teks = buat('div', 'teks');
  const waktu = buat('time', '', new Date(r.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }));
  img.src = gambar[r.hasil.toLowerCase()];
  img.alt = '';
  waktu.dateTime = r.waktu;
  li.style.setProperty('--p', (r.hasil === 'Paracetamol' ? r.keyakinan : 1 - r.keyakinan) * 100);
  teks.append(buat('strong', '', r.hasil), waktu);
  li.append(img, teks, buat('span', 'porsi'), buat('span', 'angka', persen(r.keyakinan)));
  return li;
}

async function muatRiwayat() {
  let data = [];
  let teks = 'Belum ada tablet yang diperiksa. Hasil pemeriksaan akan tercatat di sini.';
  try {
    const balasan = await fetch('/riwayat');
    if (!balasan.ok) throw new Error();
    data = await balasan.json();
  } catch {
    teks = 'Riwayat belum bisa dimuat. Pemeriksaan tablet tetap bisa dipakai.';
  }
  $('kosong').textContent = teks;
  $('kosong').hidden = data.length > 0;
  $('daftar').hidden = $('hapus').hidden = data.length === 0;
  $('daftar').replaceChildren(...data.map(baris));
}

async function hapusRiwayat() {
  const tombol = $('hapus');
  if (tombol.dataset.siap !== 'ya') {
    tombol.dataset.siap = 'ya';
    tombol.textContent = 'Tekan lagi untuk menghapus';
    setTimeout(() => { tombol.dataset.siap = ''; tombol.textContent = 'Hapus riwayat'; }, 4000);
    return;
  }
  tombol.dataset.siap = '';
  tombol.textContent = 'Hapus riwayat';
  try {
    const balasan = await fetch('/riwayat', { method: 'DELETE' });
    if (!balasan.ok) throw new Error();
    muatRiwayat();
  } catch {
    arahkan('Riwayat belum bisa dihapus. Cek koneksi internet, lalu coba lagi.', true);
  }
}

if (komputer) $('label-galeri').textContent = 'Pilih file foto';

addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.dataset.seret = 'ya';
});
addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) delete document.body.dataset.seret;
});
addEventListener('drop', (e) => {
  e.preventDefault();
  delete document.body.dataset.seret;
  pakaiFoto(e.dataTransfer.files[0]);
});

$('kamera').addEventListener('click', (e) => {
  if (!komputer) return;
  e.preventDefault();
  bukaKamera();
});
$('daftar-kamera').addEventListener('change', (e) => bukaKamera(e.target.value));
$('jepret').addEventListener('click', jepret);
$('batal').addEventListener('click', () => {
  status('awal');
  arahkan(ARAHAN);
});
addEventListener('pagehide', tutupKamera);

$('kamera').addEventListener('change', pilihFoto);
$('galeri').addEventListener('change', pilihFoto);
$('periksa').addEventListener('click', periksa);
$('hapus').addEventListener('click', hapusRiwayat);
arahkan(ARAHAN);
fetch('/siap').catch(() => {});
muatRiwayat();
