FROM python:3.12-slim
RUN pip install --no-cache-dir vosk==0.3.45
WORKDIR /srv
RUN python -c "import urllib.request,hashlib,zipfile; f=urllib.request.urlretrieve('https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip')[0]; assert hashlib.sha256(open(f,'rb').read()).hexdigest()=='30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498'; zipfile.ZipFile(f).extractall()"
COPY recognize.py .
USER nobody
CMD ["python","recognize.py"]
