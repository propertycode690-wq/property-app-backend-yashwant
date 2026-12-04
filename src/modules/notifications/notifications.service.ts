import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async createNotification(input: {
    userId: string;
    title: string;
    message: string;
    type: string;
    actionRoute?: string | null;
    dedupeWindowMs?: number;
  }) {
    if (!input.userId) return null;

    const windowMs = input.dedupeWindowMs ?? 60_000;
    if (windowMs > 0) {
      const recentSince = new Date(Date.now() - windowMs);
      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          message: input.message,
          read: false,
          createdAt: { gte: recentSince },
        },
        select: { id: true },
      });
      if (existing) return existing;
    }

    return this.prisma.notification.create({
      data: {
        userId: input.userId,
        title: input.title,
        message: input.message,
        type: input.type,
        actionRoute: input.actionRoute || null,
      },
    });
  }

  async findAllForUser(userId: string) {
    const items = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return {
      items,
      unreadCount: items.filter((n) => !n.read).length,
    };
  }

  async markAsRead(id: string, userId: string) {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Notification not found');

    return this.prisma.notification.update({
      where: { id },
      data: { read: true },
    });
  }

  async markAllAsRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
    return { success: true };
  }
}
