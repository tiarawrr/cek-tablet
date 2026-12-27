import ctypes
import os
import re
import sqlite3
import threading
import uuid
from contextlib import closing
from datetime import datetime, timezone

import numpy as np
import onnxruntime as ort
from flask import Flask, jsonify, make_response, render_template, request
from PIL import Image, ImageOps, UnidentifiedImageError

from unduh_model import cari_model

CROP = 0.6
UKURAN = 224
BATAS_YAKIN = 0.75
DATABASE_URL = os.environ.get('DATABASE_URL')

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 20 * 1024 * 1024

opsi = ort.SessionOptions()
opsi.intra_op_num_threads = 1
opsi.inter_op_num_threads = 1
opsi.enable_cpu_mem_arena = False
opsi.enable_mem_pattern = False
opsi.add_session_config_entry('session.disable_prepacking', '1')
opsi.add_session_config_entry('session.use_device_allocator_for_initializers', '1')
sesi = None
kunci = threading.Lock()
kunci_model = threading.Lock()

try:
    rapikan_memori = ctypes.CDLL('libc.so.6').malloc_trim
except (OSError, AttributeError, TypeError):
    def rapikan_memori(_):
        return 0


def siapkan_model():
    global sesi
    with kunci_model:
        if sesi is None:
            sesi = ort.InferenceSession(cari_model(), opsi, providers=['CPUExecutionProvider'])
            rapikan_memori(0)
    return sesi


def sambung():
    if DATABASE_URL:
        import psycopg
        return psycopg.connect(DATABASE_URL, connect_timeout=8, prepare_threshold=None)
    return sqlite3.connect('riwayat.db')


def jalankan(sql, data=(), ambil=False):
    with closing(sambung()) as db:
        cur = db.cursor()
        cur.execute(sql.replace('?', '%s') if DATABASE_URL else sql, data)
        hasil = cur.fetchall() if ambil else None
        db.commit()
        return hasil


def siapkan_tabel():
    nomor = 'BIGSERIAL PRIMARY KEY' if DATABASE_URL else 'INTEGER PRIMARY KEY AUTOINCREMENT'
    jalankan(f'''CREATE TABLE IF NOT EXISTS riwayat (
        id {nomor},
        id_perangkat TEXT NOT NULL,
        hasil TEXT NOT NULL,
        keyakinan REAL NOT NULL,
        waktu TEXT NOT NULL)''')
    jalankan('CREATE INDEX IF NOT EXISTS idx_perangkat ON riwayat (id_perangkat)')
    if DATABASE_URL:
        jalankan('ALTER TABLE riwayat ENABLE ROW LEVEL SECURITY')


def siapkan_gambar(berkas):
    im = Image.open(berkas)
    if im.format != 'JPEG' and im.width * im.height > 25_000_000:
        raise ValueError
    im.draft('RGB', (1600, 1600))
    im = ImageOps.exif_transpose(im).convert('RGB')
    w, h = im.size
    s = int(min(w, h) * CROP)
    x, y = (w - s) // 2, (h - s) // 2
    im = im.crop((x, y, x + s, y + s)).resize((UKURAN, UKURAN), Image.LANCZOS)
    return np.asarray(im, dtype='float32')[None]


def perangkat():
    nilai = request.cookies.get('perangkat', '')
    return nilai if re.fullmatch(r'[0-9a-f]{32}', nilai) else None


@app.get('/')
def beranda():
    balasan = make_response(render_template('index.html', crop=CROP))
    if not perangkat():
        balasan.set_cookie('perangkat', uuid.uuid4().hex, max_age=31536000, httponly=True, samesite='Lax',
                           secure=request.headers.get('X-Forwarded-Proto', request.scheme) == 'https')
    return balasan


@app.post('/prediksi')
def prediksi():
    berkas = request.files.get('foto')
    if not berkas:
        return jsonify(pesan='Pilih foto dulu.'), 400
    try:
        model = siapkan_model()
    except Exception:
        app.logger.exception('Model gagal disiapkan')
        return jsonify(pesan='Model belum siap. Tunggu sebentar, lalu tekan Periksa tablet lagi.'), 503
    try:
        with kunci:
            gambar = siapkan_gambar(berkas.stream)
            peluang = float(model.run(None, {'gambar': gambar})[0].ravel()[0])
            rapikan_memori(0)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        return jsonify(pesan='Foto tidak bisa dibaca. Pakai foto JPG atau PNG.'), 400

    hasil = 'Paracetamol' if peluang >= 0.5 else 'Antasida'
    keyakinan = peluang if peluang >= 0.5 else 1 - peluang
    waktu = datetime.now(timezone.utc).isoformat(timespec='seconds')

    tersimpan = False
    if perangkat():
        try:
            jalankan('INSERT INTO riwayat (id_perangkat, hasil, keyakinan, waktu) VALUES (?, ?, ?, ?)',
                     (perangkat(), hasil, keyakinan, waktu))
            tersimpan = True
        except Exception:
            app.logger.exception('Riwayat gagal disimpan')
    return jsonify(hasil=hasil, keyakinan=keyakinan, yakin=keyakinan >= BATAS_YAKIN, waktu=waktu, tersimpan=tersimpan)


@app.get('/riwayat')
def riwayat():
    if not perangkat():
        return jsonify([])
    try:
        data = jalankan('SELECT hasil, keyakinan, waktu FROM riwayat WHERE id_perangkat = ? ORDER BY id DESC LIMIT 30',
                        (perangkat(),), ambil=True)
    except Exception:
        app.logger.exception('Riwayat gagal dibaca')
        return jsonify(pesan='Riwayat belum bisa dimuat. Pemeriksaan tablet tetap bisa dipakai.'), 503
    return jsonify([dict(hasil=h, keyakinan=k, waktu=w) for h, k, w in data])


@app.delete('/riwayat')
def hapus_riwayat():
    try:
        jalankan('DELETE FROM riwayat WHERE id_perangkat = ?', (perangkat() or '',))
    except Exception:
        app.logger.exception('Riwayat gagal dihapus')
        return jsonify(pesan='Riwayat belum bisa dihapus. Coba lagi sebentar lagi.'), 503
    return jsonify(ok=True)


@app.get('/siap')
def siap():
    try:
        siapkan_model()
    except Exception:
        app.logger.exception('Model gagal disiapkan')
        return jsonify(siap=False), 503
    return jsonify(siap=True)


@app.get('/sehat')
def sehat():
    return 'ok'


@app.errorhandler(413)
def terlalu_besar(_):
    return jsonify(pesan='Foto lebih dari 20 MB. Pilih foto yang lebih kecil.'), 413


try:
    siapkan_tabel()
except Exception:
    app.logger.exception('Database belum tersambung')

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)
