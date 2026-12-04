"""Extract the original rising jump tone without its repeated percussive tail.

Run from any directory with the project's asset-export dependencies (pygame,
numpy). The supplied MP3 is read-only; the game uses the separate PCM WAV.
"""
import os
from pathlib import Path
import wave

os.environ.setdefault('PYGAME_HIDE_SUPPORT_PROMPT', '1')
os.environ.setdefault('SDL_AUDIODRIVER', 'dummy')

import numpy as np
import pygame

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'web/assets/audio/sfx/bugijump.mp3'
DESTINATION = SOURCE.with_name('bugijump-clean.wav')
RATE = 44100


def clean(samples):
    # The first upward pitch sweep is 0.06–0.28 s. The later bursts repeat the
    # same sound with a broad percussive attack; retain only the first sweep.
    size, hop = 2048, 128
    window = np.hanning(size)
    padded = np.pad(samples, ((size // 2, size // 2), (0, 0)))
    output = np.zeros_like(padded)
    weights = np.zeros(len(padded))
    frequencies = np.fft.rfftfreq(size, 1 / RATE)
    for offset in range(0, len(padded) - size + 1, hop):
        time = offset / RATE
        # Follow the existing fundamental instead of adding a synthetic tone.
        # A soft spectral mask rejects broadband knocks and low resonances.
        pitch = 180 + 4700 * (time - 0.065)
        distance = (frequencies - pitch) / 135
        mask = np.exp(-0.5 * distance ** 4)
        spectrum = np.fft.rfft(padded[offset:offset + size] * window[:, None], axis=0)
        filtered = np.fft.irfft(spectrum * mask[:, None], n=size, axis=0)
        output[offset:offset + size] += filtered * window[:, None]
        weights[offset:offset + size] += window ** 2
    output /= np.maximum(weights[:, None], 1e-12)
    output = output[size // 2:size // 2 + len(samples)]
    result = output[round(0.060 * RATE):round(0.280 * RATE)].copy()
    # Gentle boundaries avoid introducing a click when the short effect starts
    # or finishes. Normalize below full scale with headroom for other effects.
    attack, release = round(0.015 * RATE), round(0.030 * RATE)
    result[:attack] *= np.sin(np.linspace(0, np.pi / 2, attack))[:, None] ** 2
    result[-release:] *= np.cos(np.linspace(0, np.pi / 2, release))[:, None] ** 2
    peak = np.max(np.abs(result))
    if not np.isfinite(peak) or peak <= 0:
        raise ValueError('The source did not produce a usable jump tone')
    return np.rint(result * (0.65 / peak) * 32767).astype('<i2')


def main():
    pygame.mixer.init(frequency=RATE, size=-16, channels=2)
    try:
        samples = pygame.sndarray.array(pygame.mixer.Sound(str(SOURCE))).astype(np.float64) / 32768
    finally:
        pygame.mixer.quit()
    result = clean(samples)
    with wave.open(str(DESTINATION), 'wb') as stream:
        stream.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        stream.writeframes(result.tobytes())
    print(f'{DESTINATION.name}: {len(result) / RATE:.3f}s, stereo PCM 16-bit/{RATE}Hz')


if __name__ == '__main__':
    main()
