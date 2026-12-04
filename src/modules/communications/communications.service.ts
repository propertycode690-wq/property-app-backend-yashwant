import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateBroadcastDto,
  CreateConversationDto,
  SendMessageDto,
} from './dto/communications.dto';

@Injectable()
export class CommunicationsService {
  constructor(private readonly prisma: PrismaService) {}

  private requireCompanyId(companyId?: string | null): string {
    if (!companyId) {
      throw new ForbiddenException('Verified company context is required');
    }
    return companyId;
  }

  private formatNowLabel(): string {
    return new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  private formatBroadcastTimestamp(): string {
    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    const time = now.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${date} ${time}`;
  }

  private normalizeRole(role?: string | null): string {
    return (role || '').toUpperCase().replace(/\s+/g, '_');
  }

  private getAllowedChatRoles(viewerRole?: string): string[] | null {
    const r = this.normalizeRole(viewerRole);
    if (r === 'SUPER_ADMIN') {
      return ['Owner'];
    }
    if (r === 'PROPERTY_MANAGER') {
      return ['Owner', 'Tenant', 'Maintenance Staff'];
    }
    if (r === 'OWNER') {
      return ['Super Admin', 'Property Manager', 'Tenant', 'Maintenance Staff'];
    }
    if (r === 'TENANT' || r === 'STAFF') {
      return ['Property Manager'];
    }
    return null;
  }

  async getHubData(companyId?: string | null, viewerRole?: string, currentUserId?: string) {
    const normalizedViewerRole = this.normalizeRole(viewerRole);
    const isSuperAdmin = normalizedViewerRole === 'SUPER_ADMIN';
    const resolvedCompanyId = isSuperAdmin
      ? companyId || undefined
      : this.requireCompanyId(companyId);

    // Remove legacy shared/unscoped conversations so each chat is strictly private per user pair
    if (resolvedCompanyId) {
      await this.prisma.chatConversation.deleteMany({
        where: { companyId: resolvedCompanyId, participantAId: null },
      });
    } else if (isSuperAdmin) {
      await this.prisma.chatConversation.deleteMany({
        where: { participantAId: null },
      });
    }

    const allowedRoles = this.getAllowedChatRoles(viewerRole);
    const roleMeta = (role: string) => {
      switch (role) {
        case 'OWNER':
          return { label: 'Owner', color: '#8B5CF6' };
        case 'PROPERTY_MANAGER':
          return { label: 'Property Manager', color: '#2563EB' };
        case 'TENANT':
          return { label: 'Tenant', color: '#10B981' };
        case 'STAFF':
          return { label: 'Maintenance Staff', color: '#F59E0B' };
        case 'SUPER_ADMIN':
          return { label: 'Super Admin', color: '#7C3AED' };
        default:
          return { label: role, color: '#64748B' };
      }
    };

    const roleScopedFilter: Record<string, unknown> =
      normalizedViewerRole === 'SUPER_ADMIN'
        ? { role: 'OWNER' }
        : normalizedViewerRole === 'OWNER' && currentUserId
          ? {
              OR: [
                { role: 'SUPER_ADMIN' },
                {
                  role: 'PROPERTY_MANAGER',
                  managedProperties: { some: { ownerId: currentUserId } },
                },
                {
                  role: 'STAFF',
                  OR: [
                    { staffAssignments: { some: { property: { ownerId: currentUserId } } } },
                    { assignedTasks: { some: { request: { property: { ownerId: currentUserId } } } } },
                  ],
                },
                {
                  role: 'TENANT',
                  tenantProfile: {
                    leases: { some: { unit: { property: { ownerId: currentUserId } } } },
                  },
                },
              ],
            }
          : normalizedViewerRole === 'PROPERTY_MANAGER' && currentUserId
            ? {
                OR: [
                  {
                    role: 'OWNER',
                    ownedProperties: { some: { managerId: currentUserId } },
                  },
                  {
                    role: 'STAFF',
                    OR: [
                      { staffAssignments: { some: { property: { managerId: currentUserId } } } },
                      { assignedTasks: { some: { request: { property: { managerId: currentUserId } } } } },
                    ],
                  },
                  {
                    role: 'TENANT',
                    tenantProfile: {
                      leases: { some: { unit: { property: { managerId: currentUserId } } } },
                    },
                  },
                ],
              }
            : normalizedViewerRole === 'TENANT' && currentUserId
              ? {
                  role: 'PROPERTY_MANAGER',
                  managedProperties: {
                    some: {
                      units: {
                        some: {
                          leases: { some: { tenant: { userId: currentUserId } } },
                        },
                      },
                    },
                  },
                }
              : normalizedViewerRole === 'STAFF' && currentUserId
                ? {
                    role: 'PROPERTY_MANAGER',
                    OR: [
                      {
                        managedProperties: {
                          some: {
                            staffAssignments: { some: { staffId: currentUserId } },
                          },
                        },
                      },
                      {
                        managedProperties: {
                          some: {
                            maintenanceRequests: {
                              some: {
                                workOrders: { some: { assignedUserId: currentUserId } },
                              },
                            },
                          },
                        },
                      },
                    ],
                  }
                : { role: { in: ['OWNER', 'PROPERTY_MANAGER', 'TENANT', 'STAFF'] } };

    const scopedUsers = await this.prisma.user.findMany({
      where: {
        ...(resolvedCompanyId && !isSuperAdmin ? { companyId: resolvedCompanyId } : {}),
        isVerified: true,
        ...roleScopedFilter,
        ...(currentUserId ? { id: { not: currentUserId } } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        companyId: true,
      },
    });

    // Ensure Owners can also converse with platform Super Admins regardless of companyId
    let realUsers = scopedUsers;
    if (normalizedViewerRole === 'OWNER') {
      const superAdmins = await this.prisma.user.findMany({
        where: {
          role: 'SUPER_ADMIN',
          isVerified: true,
          ...(currentUserId ? { id: { not: currentUserId } } : {}),
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          companyId: true,
        },
      });
      if (Array.isArray(superAdmins) && superAdmins.length > 0) {
        const seen = new Set(realUsers.map((u) => u.id));
        realUsers = [...realUsers, ...superAdmins.filter((sa) => !seen.has(sa.id))];
      }
    }

    const userById = new Map(realUsers.map((u) => [u.id, u]));
    const allowedUsers = realUsers.filter((u) => {
      const label = roleMeta(String(u.role)).label;
      return !allowedRoles || allowedRoles.includes(label);
    });

    if (currentUserId) {
      const existingPairConvs = await this.prisma.chatConversation.findMany({
        where: {
          ...(resolvedCompanyId && !isSuperAdmin && normalizedViewerRole !== 'OWNER'
            ? { companyId: resolvedCompanyId }
            : {}),
          OR: [{ participantAId: currentUserId }, { participantBId: currentUserId }],
        },
        select: { participantAId: true, participantBId: true },
      });
      const existingPairs = new Set(
        existingPairConvs.map((c) => `${c.participantAId}::${c.participantBId}`),
      );

      for (const other of allowedUsers) {
        const [pA, pB] = [currentUserId, other.id].sort();
        const key = `${pA}::${pB}`;
        if (existingPairs.has(key)) continue;

        const cleanName = other.fullName.trim() || other.email;
        const meta = roleMeta(String(other.role));
        const parts = cleanName.split(/\s+/).filter(Boolean);
        const initials =
          parts.length >= 2
            ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
            : cleanName.slice(0, 2).toUpperCase();

        await this.prisma.chatConversation.create({
          data: {
            companyId:
              (other as { companyId?: string | null }).companyId ||
              resolvedCompanyId ||
              'platform-super-admin',
            participantAId: pA,
            participantBId: pB,
            name: cleanName,
            role: meta.label,
            propertyUnit: other.email,
            avatarInitials: initials,
            avatarColor: meta.color,
            onlineStatus: 'online',
            unreadCount: 0,
            lastMessage: 'Start a conversation',
            lastTime: 'Now',
          },
        });
        existingPairs.add(key);
      }
    }

    const [conversations, broadcasts] = await Promise.all([
      this.prisma.chatConversation.findMany({
        where: {
          ...(resolvedCompanyId && !isSuperAdmin && normalizedViewerRole !== 'OWNER'
            ? { companyId: resolvedCompanyId }
            : {}),
          ...(currentUserId
            ? { OR: [{ participantAId: currentUserId }, { participantBId: currentUserId }] }
            : {}),
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
      resolvedCompanyId
        ? this.prisma.broadcastRecord.findMany({
            where: { companyId: resolvedCompanyId },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const allowedUserIds = new Set(allowedUsers.map((u) => u.id));
    const visibleConversations = conversations
      .filter((c) => {
        if (!currentUserId) return true;
        const otherId =
          c.participantAId === currentUserId ? c.participantBId : c.participantAId;
        return Boolean(otherId && allowedUserIds.has(otherId));
      })
      .map((c) => {
        const otherId =
          currentUserId && c.participantAId === currentUserId
            ? c.participantBId
            : c.participantAId;
        const otherUser = otherId ? userById.get(otherId) : undefined;
        const otherName = otherUser ? otherUser.fullName.trim() || otherUser.email : c.name;
        const otherMeta = otherUser ? roleMeta(String(otherUser.role)) : { label: c.role, color: c.avatarColor };
        const parts = otherName.split(/\s+/).filter(Boolean);
        const initials =
          parts.length >= 2
            ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
            : otherName.slice(0, 2).toUpperCase();

        return {
          id: c.id,
          name: otherName,
          role: otherMeta.label,
          propertyUnit: otherUser ? otherUser.email : c.propertyUnit,
          avatarInitials: initials || c.avatarInitials,
          avatarColor: otherMeta.color,
          onlineStatus: c.onlineStatus as 'online' | 'away' | 'offline',
          lastMessage: c.lastMessage || '',
          lastTime: c.lastTime || '',
          unreadCount: c.unreadCount,
          messages: c.messages.map((m) => ({
            id: m.id,
            sender: (
              currentUserId && m.senderUserId
                ? m.senderUserId === currentUserId
                  ? 'user'
                  : 'contact'
                : m.sender
            ) as 'user' | 'contact',
            text: m.text,
            timestamp: m.timestampLabel,
            status: (m.status || 'sent') as 'sent' | 'delivered' | 'read',
          })),
        };
      })
      .filter((c) => !allowedRoles || allowedRoles.includes(c.role));

    return {
      conversations: visibleConversations,
      broadcasts: broadcasts.map((b) => ({
        id: b.id,
        title: b.title,
        message: b.message,
        channel: b.channel,
        sentAt: b.sentAtLabel,
        recipients: b.recipients,
      })),
    };
  }

  async createConversation(
    companyId: string | null | undefined,
    dto: CreateConversationDto,
    currentUserId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = this.normalizeRole(actorRole);
    const isSuperAdmin = normalizedActor === 'SUPER_ADMIN';
    if (isSuperAdmin && !/^owner$/i.test((dto.role || '').trim())) {
      throw new ForbiddenException('Super Admin can only start conversations with Owners');
    }

    const resolvedCompanyId = isSuperAdmin
      ? companyId || 'platform-super-admin'
      : this.requireCompanyId(companyId);
    const trimmedName = dto.name.trim();
    const parts = trimmedName.split(/\s+/).filter(Boolean);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        : trimmedName.slice(0, 2).toUpperCase();

    const created = await this.prisma.chatConversation.create({
      data: {
        companyId: resolvedCompanyId,
        participantAId: currentUserId || null,
        name: trimmedName,
        role: isSuperAdmin ? 'Owner' : dto.role?.trim() || 'Tenant',
        propertyUnit: dto.propertyUnit?.trim() || 'General Inquiry',
        avatarInitials: initials || 'CH',
        avatarColor: '#1765F5',
        onlineStatus: 'online',
        unreadCount: 0,
        lastMessage: 'Conversation started',
        lastTime: this.formatNowLabel(),
      },
      include: { messages: true },
    });

    return {
      id: created.id,
      name: created.name,
      role: created.role,
      propertyUnit: created.propertyUnit,
      avatarInitials: created.avatarInitials,
      avatarColor: created.avatarColor,
      onlineStatus: created.onlineStatus,
      lastMessage: created.lastMessage || '',
      lastTime: created.lastTime || '',
      unreadCount: created.unreadCount,
      messages: [],
    };
  }

  async sendMessage(
    companyId: string | null | undefined,
    conversationId: string,
    dto: SendMessageDto,
    currentUserId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = this.normalizeRole(actorRole);
    const isSuperAdmin = normalizedActor === 'SUPER_ADMIN';
    const resolvedCompanyId = isSuperAdmin ? companyId || undefined : this.requireCompanyId(companyId);

    const conv = await this.prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        ...(isSuperAdmin || normalizedActor === 'OWNER'
          ? {}
          : { companyId: resolvedCompanyId }),
        ...(currentUserId
          ? {
              OR: [{ participantAId: currentUserId }, { participantBId: currentUserId }],
            }
          : {}),
      },
    });

    if (!conv) {
      throw new NotFoundException('Conversation not found');
    }

    const otherParticipantId =
      currentUserId && conv.participantAId === currentUserId
        ? conv.participantBId
        : conv.participantAId;

    if (isSuperAdmin) {
      const otherUser = otherParticipantId
        ? await this.prisma.user.findUnique({
            where: { id: otherParticipantId },
            select: { role: true },
          })
        : null;
      const isTargetOwner = otherUser ? otherUser.role === 'OWNER' : /^owner$/i.test(conv.role);
      if (!isTargetOwner) {
        throw new ForbiddenException('Super Admin can only message Owner accounts');
      }
    } else if (normalizedActor === 'OWNER' && conv.companyId !== resolvedCompanyId) {
      const otherUser = otherParticipantId
        ? await this.prisma.user.findUnique({
            where: { id: otherParticipantId },
            select: { role: true },
          })
        : null;
      const isCounterpartySuperAdmin = otherUser
        ? otherUser.role === 'SUPER_ADMIN'
        : conv.role === 'Super Admin';
      if (!isCounterpartySuperAdmin) {
        throw new NotFoundException('Conversation not found');
      }
    }

    const text = dto.text.trim();
    const timeLabel = this.formatNowLabel();

    const message = await this.prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        senderUserId: currentUserId || null,
        sender: 'user',
        text,
        timestampLabel: timeLabel,
        status: 'sent',
      },
    });

    await this.prisma.chatConversation.update({
      where: { id: conv.id },
      data: {
        lastMessage: text,
        lastTime: timeLabel,
      },
    });

    return {
      id: message.id,
      sender: 'user' as const,
      text: message.text,
      timestamp: message.timestampLabel,
      status: (message.status || 'sent') as 'sent' | 'delivered' | 'read',
    };
  }

  async markConversationRead(
    companyId: string | null | undefined,
    conversationId: string,
    currentUserId?: string,
    actorRole?: string,
  ) {
    const normalizedActor = this.normalizeRole(actorRole);
    const isSuperAdmin = normalizedActor === 'SUPER_ADMIN';
    const resolvedCompanyId = isSuperAdmin ? companyId || undefined : this.requireCompanyId(companyId);

    const conv = await this.prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        ...(isSuperAdmin || normalizedActor === 'OWNER'
          ? {}
          : { companyId: resolvedCompanyId }),
        ...(currentUserId
          ? {
              OR: [{ participantAId: currentUserId }, { participantBId: currentUserId }],
            }
          : {}),
      },
    });

    if (!conv) {
      throw new NotFoundException('Conversation not found');
    }
    if (normalizedActor === 'OWNER' && conv.companyId !== resolvedCompanyId) {
      const otherParticipantId =
        currentUserId && conv.participantAId === currentUserId
          ? conv.participantBId
          : conv.participantAId;
      const otherUser = otherParticipantId
        ? await this.prisma.user.findUnique({
            where: { id: otherParticipantId },
            select: { role: true },
          })
        : null;
      const isCounterpartySuperAdmin = otherUser
        ? otherUser.role === 'SUPER_ADMIN'
        : conv.role === 'Super Admin';
      if (!isCounterpartySuperAdmin) {
        throw new NotFoundException('Conversation not found');
      }
    }

    await this.prisma.chatConversation.update({
      where: { id: conv.id },
      data: { unreadCount: 0 },
    });

    return { id: conv.id, unreadCount: 0 };
  }

  async createBroadcast(
    companyId: string | null | undefined,
    dto: CreateBroadcastDto,
    actorRole?: string,
  ) {
    if (actorRole) {
      const normalized = actorRole.toUpperCase().replace(/\s+/g, '_');
      if (!['SUPER_ADMIN', 'PROPERTY_MANAGER'].includes(normalized)) {
        throw new ForbiddenException('You do not have permission to send broadcasts');
      }
    }
    const resolvedCompanyId = this.requireCompanyId(companyId);
    const sentAtLabel = this.formatBroadcastTimestamp();

    const created = await this.prisma.broadcastRecord.create({
      data: {
        companyId: resolvedCompanyId,
        title: dto.title.trim(),
        message: dto.message.trim(),
        channel: dto.channel.trim(),
        recipients: dto.recipients.trim(),
        sentAtLabel,
      },
    });

    return {
      id: created.id,
      title: created.title,
      message: created.message,
      channel: created.channel,
      sentAt: created.sentAtLabel,
      recipients: created.recipients,
    };
  }
}
