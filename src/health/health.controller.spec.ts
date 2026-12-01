import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { PrismaService } from '../database/prisma.service';

describe('HealthController', () => {
  let controller: HealthController;
  let prismaService: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: {
            isHealthy: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<HealthController>(HealthController);
    prismaService = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should return ok status when database is healthy', async () => {
    jest.spyOn(prismaService, 'isHealthy').mockResolvedValue(true);

    const result = await controller.check();

    expect(result.status).toBe('ok');
    expect(result.application).toBe('WhatsLandlord API');
    expect(result.database.status).toBe('connected');
    expect(result.database.type).toBe('MySQL 8.0+ (InnoDB)');
    expect(result.timestamp).toBeDefined();
    expect(result.version).toBe('0.1.0');
  });

  it('should return degraded status when database is unhealthy', async () => {
    jest.spyOn(prismaService, 'isHealthy').mockResolvedValue(false);

    const result = await controller.check();

    expect(result.status).toBe('degraded');
    expect(result.database.status).toBe('disconnected');
  });
});
