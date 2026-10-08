// Garante a regra de ouro dos testes: nada sai da máquina.

import { describe, it, expect } from 'vitest';
import * as firestore from 'firebase/firestore';
import * as auth from 'firebase/auth';
import * as app from 'firebase/app';
import { db, auth as appAuth } from '../../renderer/js/firebase.js';

describe('Isolamento dos testes (sem Firebase real, sem rede)', () => {
  it('usa o Firestore falso em memória no lugar do SDK', () => {
    expect(firestore.__reset).toBeTypeOf('function');
    expect(db).toEqual({ __fake: 'firestore' });
  });

  it('usa o Auth falso no lugar do SDK', () => {
    expect(auth.__resetAuth).toBeTypeOf('function');
    expect(appAuth.currentUser).toBeNull();
  });

  it('o app é "inicializado" sem conectar em nada', () => {
    expect(app.initializeApp({ projectId: 'x' })).toEqual({ name: '[DEFAULT]', options: { projectId: 'x' } });
  });

  it('bloqueia fetch', () => {
    expect(() => fetch('https://firestore.googleapis.com')).toThrow(/rede/);
  });

  it('bloqueia XMLHttpRequest e WebSocket', () => {
    const xhr = new XMLHttpRequest();
    expect(() => xhr.open('GET', 'https://example.com')).toThrow(/rede/);
    expect(() => new WebSocket('wss://example.com')).toThrow(/rede/);
  });

  it('updateDoc com caminho de campo com ponto altera só o campo aninhado (igual ao SDK)', async () => {
    firestore.__seed('tasks', [{ id: 't1', name: 'A', dailyHours: { '2026-10-06': 1 } }]);
    await firestore.updateDoc(firestore.doc(null, 'tasks', 't1'), { 'dailyHours.2026-10-07': 0.5, name: 'B' });
    expect(firestore.__doc('tasks', 't1')).toEqual({
      id: 't1', name: 'B', dailyHours: { '2026-10-06': 1, '2026-10-07': 0.5 },
    });

    firestore.__seed('users', [{ id: 'u1', name: 'Ana' }]);
    await firestore.updateDoc(firestore.doc(null, 'users', 'u1'), { 'teamDashboard.defaultDays': 7 });
    expect(firestore.__doc('users', 'u1')).toEqual({ id: 'u1', name: 'Ana', teamDashboard: { defaultDays: 7 } });
  });
});
