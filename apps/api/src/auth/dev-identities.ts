export type DevIdentity = {
  userId: string;
  email: string;
  displayName: string;
  description: string;
  seed: {
    firstName: string;
    lastName: string;
    isAppOwner: boolean;
    children: { name: string; yearLevel: string | null }[];
  } | null;
};

export const DEV_IDENTITIES: DevIdentity[] = [
  {
    userId: "0b5d1c2e-7f3a-4c51-9a0e-1f6d2b8c4a01",
    email: "alex.owner@example.test",
    displayName: "Alex Morgan",
    description: "App owner, with two children",
    seed: {
      firstName: "Alex",
      lastName: "Morgan",
      isAppOwner: true,
      children: [
        { name: "Mia", yearLevel: "Year 3" },
        { name: "Leo", yearLevel: "Year 6" },
      ],
    },
  },
  {
    userId: "5e2a9d47-3b18-4f6c-8d21-7a0c9e4b3d02",
    email: "sam.parent@example.test",
    displayName: "Sam Taylor",
    description: "Parent with one child",
    seed: {
      firstName: "Sam",
      lastName: "Taylor",
      isAppOwner: false,
      children: [{ name: "Ava", yearLevel: null }],
    },
  },
  {
    userId: "9c47e1b3-6a2d-4e85-b0f9-3d5c8a1e7f03",
    email: "jordan.new@example.test",
    displayName: "Jordan Lee",
    description: "New parent: no account until first sign-in",
    seed: null,
  },
];

export function findDevIdentity(userId: string): DevIdentity | undefined {
  return DEV_IDENTITIES.find((identity) => identity.userId === userId);
}
