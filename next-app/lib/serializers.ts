import type { Chore, ChoreCompletion, House, HouseMember, HouseInvite, Transaction, User } from "@prisma/client";

export function userResponse(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: true,
  };
}

export function houseResponse(house: House & { members: (HouseMember & { user: User })[] }) {
  return {
    id: house.id,
    name: house.name,
    choreWeeks: house.choreWeeks,
    creatorId: house.creatorId,
    members: house.members.map((member) => ({
      id: member.id,
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      status: member.status,
      role: member.role,
      isCreator: member.userId === house.creatorId,
    })),
  };
}

export function inviteResponse(invite: HouseInvite & { house: House }) {
  return {
    id: invite.id,
    houseId: invite.houseId,
    houseName: invite.house.name,
    email: invite.email,
    expiresAt: invite.expiresAt.toISOString(),
  };
}

export function choreResponse(chore: Chore & { completions: ChoreCompletion[] }) {
  return {
    id: chore.id,
    houseId: chore.houseId,
    name: chore.name,
    difficulty: chore.difficulty,
    completions: chore.completions.map((completion) => ({
      id: completion.id,
      choreId: completion.choreId,
      userId: completion.userId,
      weekNumber: completion.weekNumber,
      completed: completion.completed,
    })),
  };
}

export function transactionResponse(txn: Transaction & { fromUser: User; toUser: User }) {
  return {
    id: txn.id,
    houseId: txn.houseId,
    fromUser: userResponse(txn.fromUser),
    toUser: userResponse(txn.toUser),
    amount: Number(txn.amount),
    currency: txn.currency,
    description: txn.description,
    date: txn.date.toISOString().slice(0, 10),
    paid: txn.paid,
    paidConfirmationRequested: txn.paidConfirmationRequested,
  };
}
