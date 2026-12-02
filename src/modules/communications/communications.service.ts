import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateBroadcastDto,
  CreateConversationDto,
  SendMessageDto,
} from './dto/communications.dto';

const STARTER_CONVERSATIONS = [
  {
    name: 'Sarah Jenkins',
    role: 'Tenant',
    propertyUnit: 'Skyline Heights • Unit 101',
    avatarInitials: 'SJ',
    avatarColor: '#3B82F6',
    onlineStatus: 'online',
    lastMessage: 'When will the maintenance technician arrive today?',
    lastTime: '10:42 AM',
    unreadCount: 2,
    messages: [
      {
        sender: 'contact',
        text: 'Good morning! Quick question regarding the water leak in my kitchen.',
        timestampLabel: '10:30 AM',
      },
      {
        sender: 'user',
        text: 'Hello Sarah, maintenance order WO-8842 has been dispatched to Apex Plumbing.',
        timestampLabel: '10:35 AM',
        status: 'read',
      },
      {
        sender: 'contact',
        text: 'When will the maintenance technician arrive today?',
        timestampLabel: '10:42 AM',
      },
    ],
  },
  {
    name: 'Carlos Rodriguez',
    role: 'Tenant',
    propertyUnit: 'Parkview Condos • Unit 204',
    avatarInitials: 'CR',
    avatarColor: '#10B981',
    onlineStatus: 'away',
    lastMessage: 'I submitted the November rent payment confirmation.',
    lastTime: 'Yesterday',
    unreadCount: 0,
    messages: [
      {
        sender: 'user',
        text: 'Hi Carlos, friendly reminder that rent assessment is due on the 1st.',
        timestampLabel: 'Nov 11, 2:00 PM',
        status: 'read',
      },
      {
        sender: 'contact',
        text: 'I submitted the November rent payment confirmation.',
        timestampLabel: 'Yesterday, 4:15 PM',
      },
      {
        sender: 'user',
        text: 'Received and verified in the collection ledger. Thank you!',
        timestampLabel: 'Yesterday, 4:30 PM',
        status: 'read',
      },
    ],
  },
  {
    name: 'Robert Miller',
    role: 'Property Owner',
    propertyUnit: 'Portfolio: 4 Properties (12 Units)',
    avatarInitials: 'RM',
    avatarColor: '#8B5CF6',
    onlineStatus: 'online',
    lastMessage: 'Please review the quarterly net distribution statement.',
    lastTime: 'Nov 11',
    unreadCount: 1,
    messages: [
      {
        sender: 'contact',
        text: 'Hi, have the October owner distribution payouts cleared the bank?',
        timestampLabel: 'Nov 11, 11:20 AM',
      },
      {
        sender: 'contact',
        text: 'Please review the quarterly net distribution statement.',
        timestampLabel: 'Nov 11, 11:22 AM',
      },
    ],
  },
  {
    name: 'Apex Plumbing Services',
    role: 'Vendor / Contractor',
    propertyUnit: 'HVAC & Plumbing Partner',
    avatarInitials: 'AP',
    avatarColor: '#F59E0B',
    onlineStatus: 'offline',
    lastMessage: 'Invoice #INV-9921 for Unit 101 boiler repair attached.',
    lastTime: 'Nov 09',
    unreadCount: 0,
    messages: [
      {
        sender: 'contact',
        text: 'Inspection completed at Skyline Heights Unit 101. Replaced pressure valve.',
        timestampLabel: 'Nov 09, 3:10 PM',
      },
      {
        sender: 'contact',
        text: 'Invoice #INV-9921 for Unit 101 boiler repair attached.',
        timestampLabel: 'Nov 09, 3:15 PM',
      },
    ],
  },
  {
    name: 'Elena Rostova',
    role: 'Leasing Applicant',
    propertyUnit: 'Lead • Unit 302 Showing',
    avatarInitials: 'ER',
    avatarColor: '#EC4899',
    onlineStatus: 'online',
    lastMessage: 'Is the move-in date for Dec 1st still confirmed?',
    lastTime: 'Nov 08',
    unreadCount: 0,
    messages: [
      {
        sender: 'contact',
        text: 'Hello! I completed my tenant pre-screening application.',
        timestampLabel: 'Nov 08, 1:00 PM',
      },
      {
        sender: 'contact',
        text: 'Is the move-in date for Dec 1st still confirmed?',
        timestampLabel: 'Nov 08, 1:05 PM',
      },
    ],
  },
];

const STARTER_BROADCASTS = [
  {
    title: 'Scheduled Water Maintenance Notice',
    message:
      'Water service will be temporarily interrupted this Thursday from 10:00 AM to 1:00 PM for scheduled boiler inspection.',
    channel: 'SMS + Email',
    sentAtLabel: '2026-10-26 09:30 AM',
    recipients: 'Property 1 (All Units)',
  },
  {
    title: 'Rent Due Reminder & Portal Access',
    message:
      'Friendly reminder that monthly rent assessments for November are posted. You can view invoices and pay online via resident portal.',
    channel: 'Email',
    sentAtLabel: '2026-10-24 10:00 AM',
    recipients: 'All Active Tenants',
  },
];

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

  private async ensureSeededForCompany(companyId: string) {
    // Remove legacy starter mock conversations if they are not real company users
    const realUsers = await this.prisma.user.findMany({
      where: {
        companyId,
        isVerified: true,
        role: { in: ['OWNER', 'PROPERTY_MANAGER', 'TENANT', 'STAFF'] },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
      },
    });

    const realNamesLower = new Set(realUsers.map((u) => u.fullName.trim().toLowerCase()));
    const legacyMocks = ['Sarah Jenkins', 'Carlos Rodriguez', 'Robert Miller', 'Apex Plumbing Services', 'Elena Rostova']
      .filter((name) => !realNamesLower.has(name.toLowerCase()));

    if (legacyMocks.length > 0) {
      await this.prisma.chatConversation.deleteMany({
        where: {
          companyId,
          name: { in: legacyMocks },
        },
      });
    }

    const existingConvs = await this.prisma.chatConversation.findMany({
      where: { companyId },
      select: { name: true },
    });
    const existingNames = new Set(existingConvs.map((c) => c.name.trim().toLowerCase()));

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
        default:
          return { label: role, color: '#64748B' };
      }
    };

    for (const u of realUsers) {
      const cleanName = u.fullName.trim() || u.email;
      if (existingNames.has(cleanName.toLowerCase())) continue;
      const meta = roleMeta(String(u.role));
      const parts = cleanName.split(/\s+/).filter(Boolean);
      const initials =
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : cleanName.slice(0, 2).toUpperCase();

      await this.prisma.chatConversation.create({
        data: {
          companyId,
          name: cleanName,
          role: meta.label,
          propertyUnit: u.email,
          avatarInitials: initials,
          avatarColor: meta.color,
          onlineStatus: 'online',
          unreadCount: 0,
          lastMessage: 'Start a conversation',
          lastTime: 'Now',
        },
      });
      existingNames.add(cleanName.toLowerCase());
    }

    const bcCount = await this.prisma.broadcastRecord.count({ where: { companyId } });
    if (bcCount === 0) {
      await this.prisma.broadcastRecord.createMany({
        data: STARTER_BROADCASTS.map((b) => ({
          companyId,
          ...b,
        })),
      });
    }
  }

  private getAllowedChatRoles(viewerRole?: string): string[] | null {
    const r = (viewerRole || '').toUpperCase();
    if (r === 'SUPER_ADMIN' || r === 'ADMIN') {
      return ['Property Manager', 'Owner', 'Tenant', 'Maintenance Staff'];
    }
    if (r === 'PROPERTY_MANAGER') {
      return ['Owner', 'Tenant', 'Maintenance Staff'];
    }
    if (r === 'OWNER') {
      return ['Property Manager', 'Tenant', 'Maintenance Staff'];
    }
    if (r === 'TENANT' || r === 'STAFF') {
      return ['Property Manager'];
    }
    return null;
  }

  async getHubData(companyId?: string | null, viewerRole?: string, currentUserId?: string) {
    const resolvedCompanyId = this.requireCompanyId(companyId);

    // Remove legacy shared/unscoped conversations so each chat is strictly private per user pair
    await this.prisma.chatConversation.deleteMany({
      where: { companyId: resolvedCompanyId, participantAId: null },
    });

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
        case 'ADMIN':
          return { label: 'Super Admin', color: '#7C3AED' };
        default:
          return { label: role, color: '#64748B' };
      }
    };

    const realUsers = await this.prisma.user.findMany({
      where: {
        companyId: resolvedCompanyId,
        isVerified: true,
        role: { in: ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'PROPERTY_MANAGER', 'TENANT', 'STAFF'] },
        ...(currentUserId ? { id: { not: currentUserId } } : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
      },
    });

    const userById = new Map(realUsers.map((u) => [u.id, u]));
    const allowedUsers = realUsers.filter((u) => {
      const label = roleMeta(String(u.role)).label;
      return !allowedRoles || allowedRoles.includes(label);
    });

    if (currentUserId) {
      const existingPairConvs = await this.prisma.chatConversation.findMany({
        where: {
          companyId: resolvedCompanyId,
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
            companyId: resolvedCompanyId,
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
          companyId: resolvedCompanyId,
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
      this.prisma.broadcastRecord.findMany({
        where: { companyId: resolvedCompanyId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const visibleConversations = conversations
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
  ) {
    const resolvedCompanyId = this.requireCompanyId(companyId);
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
        role: dto.role?.trim() || 'Tenant',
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
  ) {
    const resolvedCompanyId = this.requireCompanyId(companyId);
    const conv = await this.prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        companyId: resolvedCompanyId,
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
  ) {
    const resolvedCompanyId = this.requireCompanyId(companyId);
    const conv = await this.prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        companyId: resolvedCompanyId,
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
      if (!['SUPER_ADMIN', 'ADMIN', 'PROPERTY_MANAGER'].includes(normalized)) {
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
