import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { createCorsOptions } from '../src/config/cors.config';

describe('App E2E (Phase 1 Foundation)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      process.env.DATABASE_URL = 'mysql://test:test@localhost:3306/test_db';
    }
    if (!process.env.JWT_ACCESS_SECRET) {
      process.env.JWT_ACCESS_SECRET = 'e2e_test_secret_at_least_32_characters_long_12345';
    }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        isHealthy: jest.fn().mockResolvedValue(true),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.enableCors(createCorsOptions('http://localhost:8081', 'test'));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('/api/v1/health (GET) returns expected response', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:8081')
      .expect(200)
      .expect((res) => {
        expect(res.headers['access-control-allow-origin']).toBe('http://localhost:8081');
        expect(res.headers['access-control-allow-credentials']).toBe('true');
        expect(res.body).toHaveProperty('status', 'ok');
        expect(res.body).toHaveProperty('timestamp');
        expect(res.body).toHaveProperty('application', 'WhatsLandlord API');
        expect(res.body).toHaveProperty('version', '0.1.0');
        expect(res.body).toHaveProperty('database', {
          status: 'connected',
          type: 'MySQL 8.0+ (InnoDB)',
        });
      });
  });

  it('denies unapproved CORS origin', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://unapproved.example.com')
      .expect(200)
      .expect((res) => {
        expect(res.headers['access-control-allow-origin']).toBeUndefined();
      });
  });

  it('returns GlobalExceptionFilter format for unknown /api/v1 routes', () => {
    return request(app.getHttpServer())
      .get('/api/v1/non-existent-route')
      .expect(404)
      .expect((res) => {
        expect(res.body).toHaveProperty('error');
        expect(res.body.error).toHaveProperty('code', 'Not Found');
        expect(res.body.error).toHaveProperty('timestamp');
        expect(res.body.error).toHaveProperty('path', '/api/v1/non-existent-route');
        expect(res.body.error).not.toHaveProperty('stack');
      });
  });
});
