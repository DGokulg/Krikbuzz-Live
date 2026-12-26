Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(44100, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
try {
 $speaker.Rate = -1
 $speaker.SetOutputToWaveFile((Join-Path $PWD 'tests/voice.wav'), $format)
 $speaker.Speak('Who is the top scorer?')
} finally { $speaker.Dispose() }
