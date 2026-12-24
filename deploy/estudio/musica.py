#!/usr/bin/env python3
"""Compone la música del baile de Anastasia: guitarra, bajo y percusión sintetizados, sin derechos de nadie.
   python deploy/estudio/musica.py baile.wav 20 100      (salida, segundos, pulsos por minuto)"""
import sys, wave
import numpy as np

R = 48000
azar = np.random.default_rng(4)

def cuerda(hz, s, brillo=.5):
    """Karplus-Strong: una cuerda pulsada."""
    n, largo = int(R * s), max(2, int(round(R / hz))); y = np.zeros(n + largo)
    r = azar.uniform(-1, 1, largo); y[:largo] = np.convolve(np.r_[r, r[:8]], np.ones(8) / 8, 'same')[:largo] * (1 - brillo) + r * brillo
    for i in range(largo, n + largo, largo):
        a = y[i - largo:i]; y[i:i + largo] = (.996 * .5 * (a + np.r_[a[-1], a[:-1]]))[:len(y[i:i + largo])]
    return y[:n] / abs(y).max() * np.exp(-np.arange(n) / R * 1.6)
def bombo():
    t = np.arange(int(R * .28)) / R; return np.sin(2 * np.pi * (48 * t + 9 * (1 - np.exp(-t * 32)))) * np.exp(-t * 13)
def caja():
    t = np.arange(int(R * .16)) / R; return (azar.normal(0, .5, len(t)) * np.exp(-t * 30) + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 26) * .5) * .7
def maraca(f):
    t = np.arange(int(R * .06)) / R; x = azar.normal(0, 1, len(t)); return np.diff(np.r_[0, x]) * np.exp(-t * 70) * f
def bajo(hz, s):
    t = np.arange(int(R * s)) / R; return np.tanh(1.5 * np.sin(2 * np.pi * hz * t) + .3 * np.sin(4 * np.pi * hz * t)) * np.minimum(1, t * 120) * np.exp(-t * 2.2)
nota = lambda m: 440 * 2 ** ((m - 69) / 12)

def componer(segundos, ppm):
    y = np.zeros((int(R * (segundos + 2)), 2)); sem = 60 / ppm / 4
    def pon(x, paso, vol=1., lado=0.):
        i = int(paso * sem * R)
        if i < len(y): x = x[:len(y) - i]; y[i:i + len(x), 0] += x * vol * (1 - max(0, lado)); y[i:i + len(x), 1] += x * vol * (1 + min(0, lado))
    acordes = [(45, [57, 60, 64, 69]), (41, [57, 60, 65, 69]), (48, [55, 60, 64, 67]), (43, [55, 59, 62, 67])]   # Am F C G
    canto = {0: 76, 3: 74, 6: 72, 10: 74, 12: 76, 16: 77, 19: 76, 22: 72, 28: 69, 32: 79, 35: 76, 38: 72, 42: 74, 44: 76, 48: 74, 51: 71, 54: 67, 60: 71}
    for paso in range(int(segundos / sem)):
        compas, k = paso // 16, paso % 16; raiz, notas = acordes[compas % 4]
        if k % 4 == 0: pon(bombo(), paso, .5)
        if k in (3, 6, 11, 14): pon(caja(), paso, .42, .15)
        pon(maraca(.16 if k % 4 == 2 else .08), paso + (.12 if k % 2 else 0), 1, -.3)
        if k in (0, 3, 6, 8, 11, 14): pon(bajo(nota(raiz if k != 14 else raiz + 7), sem * 2.6), paso, .2)
        pon(cuerda(nota(notas[[0, 2, 1, 3, 2, 1, 3, 2][k // 2]]), .9, .55), paso, .5, .35) if k % 2 == 0 else None
        if compas >= 2 and paso % 64 in canto: pon(cuerda(nota(canto[paso % 64]), 1.3, .8), paso, .85, -.25)
    for d, g in ((.031, .16), (.047, .12), (.083, .08)): n = int(d * R); y[n:] += y[:-n, ::-1] * g          # sala
    y = np.tanh(y[:int(R * segundos)] * 1.15); y /= abs(y).max() / .82
    f = int(R * 1.4); y[-f:] *= np.linspace(1, 0, f)[:, None] ** 1.5; return y

if __name__ == '__main__':
    if len(sys.argv) != 4: sys.exit(__doc__)
    y = componer(float(sys.argv[2]), float(sys.argv[3]))
    with wave.open(sys.argv[1], 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((y * 32767).astype('<i2').tobytes())
