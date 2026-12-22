import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { app } from '../../src/app';
import { clienteComo } from './helpers';
import { USUARIA_A, senhaDeTeste } from './usuarias';

// Fumaça do tubo HTTP: o app montado em src/app.ts responde em memória pelo
// supertest, com o authMiddleware real validando o token no lawfy-test.
// Só leitura: não cria nada.

describe('fumaça HTTP (supertest)', () => {
  let token: string;

  beforeAll(async () => {
    ({ token } = await clienteComo(USUARIA_A, senhaDeTeste()));
  });

  it('GET /clientes com o token da teste-a responde 200 com uma lista', async () => {
    // Act
    const resposta = await request(app).get('/clientes').set('Authorization', `Bearer ${token}`);

    // Assert
    expect(resposta.status).toBe(200);
    expect(Array.isArray(resposta.body)).toBe(true);
  });

  it('GET /clientes sem token responde 401', async () => {
    // Act
    const resposta = await request(app).get('/clientes');

    // Assert
    expect(resposta.status).toBe(401);
    expect(resposta.body).toEqual({ erro: 'Token não fornecido' });
  });
});
