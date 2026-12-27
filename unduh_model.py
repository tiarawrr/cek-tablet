import os
import sys
import urllib.request

tujuan = 'model_tablet.onnx'
url = os.environ.get('MODEL_URL')

if os.path.exists(tujuan):
    print('Model sudah ada')
elif not url:
    sys.exit('MODEL_URL belum diisi')
else:
    urllib.request.urlretrieve(url, tujuan)
    ukuran = os.path.getsize(tujuan) / 1e6
    if ukuran < 50:
        os.remove(tujuan)
        sys.exit('MODEL_URL bukan link langsung ke file model')
    print(f'Model terunduh: {ukuran:.0f} MB')
