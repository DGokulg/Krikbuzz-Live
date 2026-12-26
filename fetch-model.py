"""Download and verify Qwen once in the Docker model volume."""
import hashlib
from pathlib import Path
import urllib.request

model = Path('/models/qwen.gguf')
partial = model.with_suffix('.part')
url = 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf'
if not model.exists():
    urllib.request.urlretrieve(url, partial)
with (model if model.exists() else partial).open('rb') as data:
    digest = hashlib.file_digest(data, 'sha256').hexdigest()
if digest != '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e':
    raise RuntimeError('Qwen model checksum failed')
if not model.exists():
    partial.replace(model)
