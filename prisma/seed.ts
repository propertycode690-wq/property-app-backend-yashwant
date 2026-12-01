import { PrismaClient, UserRole, PropertyType, PropertyStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding initial data for WhatsLandlord...');

  // 1. Create or find default Demo Company
  const company = await prisma.company.upsert({
    where: { id: 'comp-skyline-001' },
    update: {},
    create: {
      id: 'comp-skyline-001',
      name: 'Skyline Properties Inc.',
      plan: 'ENTERPRISE',
      status: 'ACTIVE',
      settings: {
        create: {
          lateFeeType: 'PERCENTAGE',
          lateFeeAmount: 5.0,
          gracePeriodDays: 5,
          mgmtFeePct: 8.0,
        },
      },
    },
  });

  const passwordHash = await bcrypt.hash('123456', 10);

  // 2. Demo Users matching frontend DEMO_ROLES in login.tsx
  const demoUsers = [
    {
      id: 'usr-admin-001',
      email: 'admin@gmail.com',
      fullName: 'System Administrator',
      role: UserRole.SUPER_ADMIN,
      companyId: company.id,
      phone: '(555) 000-0001',
    },
    {
      id: 'usr-superadmin-001',
      email: 'superadmin@whatslandlord.com',
      fullName: 'Platform Master',
      role: UserRole.SUPER_ADMIN,
      companyId: company.id,
      phone: '(555) 000-0002',
    },
    {
      id: 'usr-manager-001',
      email: 'manager@skylineapartments.com',
      fullName: 'Amalfi Arvelo Castillo',
      role: UserRole.PROPERTY_MANAGER,
      companyId: company.id,
      phone: '(555) 123-4567',
    },
    {
      id: 'usr-owner-001',
      email: 'owner@divinerealestate.com',
      fullName: 'David Vance',
      role: UserRole.OWNER,
      companyId: company.id,
      phone: '(555) 234-5678',
    },
    {
      id: 'usr-tenant-001',
      email: 'tenant@skylineapartments.com',
      fullName: 'Sarah Jenkins',
      role: UserRole.TENANT,
      companyId: company.id,
      phone: '(555) 345-6789',
    },
    {
      id: 'usr-staff-001',
      email: 'staff@skylineapartments.com',
      fullName: 'Marcus Miller',
      role: UserRole.STAFF,
      companyId: company.id,
      phone: '(555) 456-7890',
    },
    {
      id: 'usr-collection-001',
      email: 'recovery@whatslandlord.com',
      fullName: 'Alex Morgan',
      role: UserRole.COLLECTION,
      companyId: company.id,
      phone: '(555) 567-8901',
    },
  ];

  for (const user of demoUsers) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        passwordHash,
        role: user.role,
        fullName: user.fullName,
        companyId: user.companyId,
      },
      create: {
        id: user.id,
        email: user.email,
        passwordHash,
        fullName: user.fullName,
        role: user.role,
        companyId: user.companyId,
        phone: user.phone,
        isVerified: true,
      },
    });
  }

  // 3. Create Sample Property & Units for initial data
  const property = await prisma.property.upsert({
    where: { id: 'prop-skyline-tower-001' },
    update: {},
    create: {
      id: 'prop-skyline-tower-001',
      companyId: company.id,
      name: 'Skyline Tower & Residences',
      address: '742 Evergreen Terrace',
      city: 'Austin',
      state: 'TX',
      zip: '78701',
      type: PropertyType.MULTI_FAMILY,
      totalUnits: 24,
      occupiedUnits: 22,
      monthlyRevenue: 48500.0,
      status: PropertyStatus.OCCUPIED,
      rating: 4.9,
      yearBuilt: 2021,
      manager: 'Amalfi Arvelo Castillo',
      description: 'Luxury high-rise residential complex featuring smart units, rooftop lounge, and infinity pool.',
    },
  });

  const unit = await prisma.propertyUnit.upsert({
    where: {
      propertyId_unitNumber: {
        propertyId: property.id,
        unitNumber: '101',
      },
    },
    update: {},
    create: {
      id: 'unit-skyline-101',
      propertyId: property.id,
      unitNumber: '101',
      bedrooms: 2,
      bathrooms: 2.0,
      sqft: 980,
      rentAmount: 2200.0,
      status: 'OCCUPIED',
    },
  });

  // 4. Create sample Tenant record linked to Sarah Jenkins
  await prisma.tenant.upsert({
    where: { id: 'tenant-sarah-001' },
    update: {},
    create: {
      id: 'tenant-sarah-001',
      userId: 'usr-tenant-001',
      name: 'Sarah Jenkins',
      email: 'tenant@skylineapartments.com',
      phone: '(555) 345-6789',
      balance: 0.0,
      emergencyContact: 'Robert Jenkins - (555) 999-1122',
      verified: true,
      leases: {
        create: {
          id: 'lease-sarah-001',
          unitId: unit.id,
          startDate: new Date('2026-01-01'),
          endDate: new Date('2026-12-31'),
          monthlyRent: 2200.0,
          securityDeposit: 2200.0,
          status: 'ACTIVE',
        },
      },
    },
  });

  // Additional demo properties
  const prop2 = await prisma.property.upsert({
    where: { id: 'prop-grand-horizon-002' },
    update: {},
    create: {
      id: 'prop-grand-horizon-002',
      companyId: company.id,
      name: 'Grand Horizon Estates',
      address: '1204 Sunset Blvd',
      city: 'Dallas',
      state: 'TX',
      zip: '75201',
      type: PropertyType.LUXURY_CONDO,
      totalUnits: 12,
      occupiedUnits: 11,
      monthlyRevenue: 26000.0,
      status: PropertyStatus.OCCUPIED,
      rating: 4.8,
      yearBuilt: 2022,
      manager: 'Amalfi Arvelo Castillo',
      description: 'Gated luxury condo community with tennis courts and concierge services.',
    },
  });

  await prisma.propertyUnit.upsert({
    where: {
      propertyId_unitNumber: {
        propertyId: prop2.id,
        unitNumber: '201',
      },
    },
    update: {},
    create: {
      id: 'unit-horizon-201',
      propertyId: prop2.id,
      unitNumber: '201',
      bedrooms: 3,
      bathrooms: 2.5,
      sqft: 1450,
      rentAmount: 2850.0,
      status: 'OCCUPIED',
    },
  });

  const prop3 = await prisma.property.upsert({
    where: { id: 'prop-oakridge-suites-003' },
    update: {},
    create: {
      id: 'prop-oakridge-suites-003',
      companyId: company.id,
      name: 'Oakridge Luxury Suites',
      address: '450 North Oakway',
      city: 'Houston',
      state: 'TX',
      zip: '77002',
      type: PropertyType.COMMERCIAL,
      totalUnits: 8,
      occupiedUnits: 7,
      monthlyRevenue: 34000.0,
      status: PropertyStatus.OCCUPIED,
      rating: 4.7,
      yearBuilt: 2020,
      manager: 'Amalfi Arvelo Castillo',
      description: 'Modern mixed-use commercial and executive residential suites.',
    },
  });

  await prisma.propertyUnit.upsert({
    where: {
      propertyId_unitNumber: {
        propertyId: prop3.id,
        unitNumber: 'Suite-A',
      },
    },
    update: {},
    create: {
      id: 'unit-oakridge-a',
      propertyId: prop3.id,
      unitNumber: 'Suite-A',
      bedrooms: 1,
      bathrooms: 1.0,
      sqft: 750,
      rentAmount: 3200.0,
      status: 'OCCUPIED',
    },
  });

  console.log('Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
