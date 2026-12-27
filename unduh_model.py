import os
import urllib.request

NAMA = 'model_tablet.onnx'
URL = os.environ.get('MODEL_URL') or 'https://github.com/tiarawrr/cek-tablet/releases/download/v1/model_tablet.onnx'


def utuh(jalur):
    return os.path.exists(jalur) and os.path.getsize(jalur) > 50_000_000


def ambil_model(folder):
    tujuan = os.path.join(folder, NAMA)
    if utuh(tujuan):
        return tujuan
    sementara = tujuan + '.unduh'
    urllib.request.urlretrieve(URL, sementara)
    if not utuh(sementara):
        os.remove(sementara)
        raise RuntimeError('MODEL_URL bukan link langsung ke file model')
    os.replace(sementara, tujuan)
    return tujuan


def cari_model():
    bawaan = os.path.join(os.path.dirname(os.path.abspath(__file__)), NAMA)
    return bawaan if utuh(bawaan) else ambil_model('/tmp')


if __name__ == '__main__':
    jalur = ambil_model('.')
    print(f'Model siap: {os.path.getsize(jalur) / 1e6:.0f} MB')
