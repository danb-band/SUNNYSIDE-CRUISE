import { createHash, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@libs/prisma/client";
import OrgRepository from "@features/org/repository";
import { resetDb } from "../helpers/db";
import {
  at,
  type Band,
  createBand,
  createEvent,
  createMember,
  createOrg,
  createPlayer,
  createSong,
  createUser,
  PAST,
} from "../helpers/factories";

const DAY = 24 * 60 * 60 * 1000;
const EMAIL = "guest@test.local";

const createInvitation = (
  orgId: string,
  data: {
    email?: string;
    status?: "PENDING" | "ACCEPTED" | "EXPIRED" | "CANCELLED";
    expiresAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
  } = {},
) =>
  prisma.orgInvitation.create({
    data: {
      orgId,
      email: EMAIL,
      token: randomUUID(),
      expiresAt: new Date(Date.now() + DAY),
      ...data,
    },
  });

const expired = () => new Date(Date.now() - DAY);

describe("OrgRepository", () => {
  let mine: Band;
  let other: Band;

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
  });

  describe("밴드", () => {
    it("getOrgById와 getOrgBySlug는 밴드를 찾고, 없으면 null이다", async () => {
      expect(await OrgRepository.getOrgById(mine.org.id)).toMatchObject({ id: mine.org.id });
      expect(await OrgRepository.getOrgBySlug(mine.org.slug)).toMatchObject({ id: mine.org.id });
      expect(await OrgRepository.getOrgById(randomUUID())).toBeNull();
      expect(await OrgRepository.getOrgBySlug("없는-slug")).toBeNull();
    });

    it("getOrgsByUserId는 가입한 밴드만 반환한다", async () => {
      await createMember(other.org.id, mine.owner.id);
      const third = await createOrg();

      const orgs = await OrgRepository.getOrgsByUserId(mine.owner.id);

      expect(orgs.map((o) => o.id).sort()).toEqual([mine.org.id, other.org.id].sort());
      expect(orgs.map((o) => o.id)).not.toContain(third.id);
    });

    it("createOrg는 밴드를 만들고, 중복 slug는 거부한다", async () => {
      const org = await OrgRepository.createOrg({ name: "새 밴드", slug: "new-band" });
      expect(org).toMatchObject({ name: "새 밴드", slug: "new-band" });
      await expect(
        OrgRepository.createOrg({ name: "또 다른 밴드", slug: "new-band" }),
      ).rejects.toMatchObject({ code: "P2002" });
    });

    it("createOrg와 addMember는 전달받은 트랜잭션과 함께 롤백된다", async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          const org = await OrgRepository.createOrg({ name: "취소", slug: "rollback" }, tx);
          await OrgRepository.addMember(org.id, mine.owner.id, "OWNER", tx);
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(await OrgRepository.getOrgBySlug("rollback")).toBeNull();
    });

    it("updateOrg는 대상 밴드의 이름만 바꾼다", async () => {
      const updated = await OrgRepository.updateOrg(mine.org.id, { name: "개명" });
      expect(updated).toMatchObject({ name: "개명", slug: mine.org.slug });
      expect(await OrgRepository.getOrgById(other.org.id)).toMatchObject({ name: "밴드" });
    });

    it("updateOrg는 updatedAt을 갱신한다", async () => {
      const org = await createOrg({ updatedAt: PAST });
      const updated = await OrgRepository.updateOrg(org.id, { name: "개명" });
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });

    it("hardDeleteOrg는 멤버와 초대를 함께 삭제한다", async () => {
      const org = await createOrg();
      await createMember(org.id, mine.owner.id, "OWNER");
      await createInvitation(org.id);

      await OrgRepository.hardDeleteOrg(org.id);

      expect(await OrgRepository.getOrgById(org.id)).toBeNull();
      expect(await prisma.orgMember.count({ where: { orgId: org.id } })).toBe(0);
      expect(await prisma.orgInvitation.count({ where: { orgId: org.id } })).toBe(0);
    });

    it("hardDeleteOrg는 시즌이나 일정이 남아 있으면 실패한다", async () => {
      await expect(OrgRepository.hardDeleteOrg(mine.org.id)).rejects.toMatchObject({
        code: "P2003",
      });
    });

    it("hardDeleteOrg는 전달받은 트랜잭션과 함께 롤백된다", async () => {
      const org = await createOrg();
      await expect(
        prisma.$transaction(async (tx) => {
          await OrgRepository.hardDeleteOrg(org.id, tx);
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(await OrgRepository.getOrgById(org.id)).not.toBeNull();
    });
  });

  describe("소속 밴드 조회", () => {
    it("곡, 시즌, 일정이 속한 밴드의 id를 반환한다", async () => {
      expect(await OrgRepository.getOrgIdBySongId(mine.song.id)).toBe(mine.org.id);
      expect(await OrgRepository.getOrgIdBySeasonId(mine.season.id)).toBe(mine.org.id);
      expect(await OrgRepository.getOrgIdByEvent(mine.event.id)).toBe(mine.org.id);
    });

    it("대상이 없거나 삭제된 곡이면 null이다", async () => {
      const deleted = await createSong(mine.season.id, mine.owner.id, { deletedAt: PAST });
      expect(await OrgRepository.getOrgIdBySongId(deleted.id)).toBeNull();
      expect(await OrgRepository.getOrgIdBySongId(randomUUID())).toBeNull();
      expect(await OrgRepository.getOrgIdBySeasonId(randomUUID())).toBeNull();
      expect(await OrgRepository.getOrgIdByEvent(randomUUID())).toBeNull();
    });
  });

  describe("멤버", () => {
    it("addMember는 같은 사람을 같은 밴드에 두 번 추가하지 못한다", async () => {
      const user = await createUser();
      expect(await OrgRepository.addMember(mine.org.id, user.id, "MEMBER")).toMatchObject({
        orgId: mine.org.id,
        userId: user.id,
        role: "MEMBER",
      });
      await expect(OrgRepository.addMember(mine.org.id, user.id, "MEMBER")).rejects.toMatchObject({
        code: "P2002",
      });
    });

    it("getMember는 해당 밴드의 멤버십만 반환한다", async () => {
      expect(await OrgRepository.getMember(mine.org.id, mine.owner.id)).toMatchObject({
        role: "OWNER",
      });
      expect(await OrgRepository.getMember(other.org.id, mine.owner.id)).toBeNull();
    });

    it("getOrgMembers는 해당 밴드의 멤버만 프로필과 함께 반환한다", async () => {
      const members = await OrgRepository.getOrgMembers(mine.org.id);
      expect(members).toHaveLength(1);
      expect(members[0]).toMatchObject({
        userId: mine.owner.id,
        profile: { id: mine.owner.id, name: "오너" },
      });
    });

    it("updateMemberRole은 해당 밴드의 역할만 바꾼다", async () => {
      const user = await createUser();
      await createMember(mine.org.id, user.id);
      await createMember(other.org.id, user.id);

      await OrgRepository.updateMemberRole(mine.org.id, user.id, "OWNER");

      expect(await OrgRepository.getMember(mine.org.id, user.id)).toMatchObject({ role: "OWNER" });
      expect(await OrgRepository.getMember(other.org.id, user.id)).toMatchObject({
        role: "MEMBER",
      });
    });

    it("updateMemberRole은 updatedAt을 갱신한다", async () => {
      const user = await createUser();
      await prisma.orgMember.create({
        data: { orgId: mine.org.id, userId: user.id, role: "MEMBER", updatedAt: PAST },
      });
      const updated = await OrgRepository.updateMemberRole(mine.org.id, user.id, "OWNER");
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });

    it("removeMember는 해당 밴드의 멤버십만 지운다", async () => {
      const user = await createUser();
      await createMember(mine.org.id, user.id);
      await createMember(other.org.id, user.id);

      await OrgRepository.removeMember(mine.org.id, user.id);

      expect(await OrgRepository.getMember(mine.org.id, user.id)).toBeNull();
      expect(await OrgRepository.getMember(other.org.id, user.id)).not.toBeNull();
    });

    it("removeMember를 해도 그 사람의 파트와 참석 기록은 남는다", async () => {
      const user = await createUser();
      await createMember(mine.org.id, user.id);
      await createPlayer(mine.song.id, user.id);
      const event = await createEvent(mine.org.id);
      await prisma.calendarEventRsvp.create({
        data: { eventId: event.id, userId: user.id, status: "ATTENDING" },
      });

      await OrgRepository.removeMember(mine.org.id, user.id);

      expect(await prisma.player.count({ where: { userId: user.id, deletedAt: null } })).toBe(1);
      expect(await prisma.calendarEventRsvp.count({ where: { userId: user.id } })).toBe(1);
    });

    it("멤버가 아닌 사람의 역할 변경과 제거는 실패한다", async () => {
      await expect(
        OrgRepository.updateMemberRole(mine.org.id, other.owner.id, "OWNER"),
      ).rejects.toMatchObject({ code: "P2025" });
      await expect(OrgRepository.removeMember(mine.org.id, other.owner.id)).rejects.toMatchObject({
        code: "P2025",
      });
    });
  });

  describe("초대 생성", () => {
    it("평문 토큰을 반환하고 DB에는 SHA-256 해시만 저장한다", async () => {
      const invitation = await OrgRepository.createInvitation(mine.org.id, EMAIL, "MEMBER");
      const saved = await prisma.orgInvitation.findUniqueOrThrow({ where: { id: invitation.id } });

      expect(invitation.token).toMatch(/^[0-9a-f]{64}$/);
      expect(saved.token).toBe(createHash("sha256").update(invitation.token).digest("hex"));
      expect(saved).toMatchObject({
        orgId: mine.org.id,
        email: EMAIL,
        role: "MEMBER",
        status: "PENDING",
        emailSentAt: null,
      });
    });

    it("7일 뒤에 만료된다", async () => {
      const before = Date.now();
      const { expiresAt } = await OrgRepository.createInvitation(mine.org.id, EMAIL, "MEMBER");
      const after = Date.now();
      expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + 7 * DAY);
      expect(expiresAt.getTime()).toBeLessThanOrEqual(after + 7 * DAY);
    });

    it("같은 밴드에 같은 이메일의 PENDING 초대는 하나만 허용한다", async () => {
      await createInvitation(mine.org.id, { status: "CANCELLED" });
      await OrgRepository.createInvitation(mine.org.id, EMAIL, "MEMBER");

      await expect(
        OrgRepository.createInvitation(mine.org.id, EMAIL, "MEMBER"),
      ).rejects.toMatchObject({ code: "P2002" });
      await expect(
        OrgRepository.createInvitation(other.org.id, EMAIL, "MEMBER"),
      ).resolves.toMatchObject({ orgId: other.org.id });
    });

    it("전달받은 트랜잭션과 함께 롤백된다", async () => {
      await expect(
        prisma.$transaction(async (tx) => {
          await OrgRepository.createInvitation(mine.org.id, EMAIL, "MEMBER", tx);
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(await prisma.orgInvitation.count()).toBe(0);
    });
  });

  describe("초대 조회", () => {
    it("getInvitationByToken은 평문 토큰으로만 찾는다", async () => {
      const { id, token } = await OrgRepository.createInvitation(mine.org.id, EMAIL, "MEMBER");
      const saved = await prisma.orgInvitation.findUniqueOrThrow({ where: { id } });

      expect(await OrgRepository.getInvitationByToken(token)).toMatchObject({ id });
      expect(await OrgRepository.getInvitationByToken(saved.token)).toBeNull();
    });

    it("getInvitationById는 밴드와 상태에 관계없이 id로 찾는다", async () => {
      const { id } = await createInvitation(mine.org.id, { status: "CANCELLED" });
      expect(await OrgRepository.getInvitationById(id)).toMatchObject({ id });
      expect(await OrgRepository.getInvitationById(randomUUID())).toBeNull();
    });

    it("getInvitationByIdAndOrgId는 다른 밴드의 초대를 반환하지 않는다", async () => {
      const { id } = await createInvitation(mine.org.id);
      expect(await OrgRepository.getInvitationByIdAndOrgId(id, mine.org.id)).toMatchObject({ id });
      expect(await OrgRepository.getInvitationByIdAndOrgId(id, other.org.id)).toBeNull();
      expect(await OrgRepository.getInvitationByIdAndOrgId(randomUUID(), mine.org.id)).toBeNull();
    });

    it("getValidPendingInvitationByEmail은 해당 밴드의 만료되지 않은 PENDING만 찾는다", async () => {
      await createInvitation(other.org.id);
      await createInvitation(mine.org.id, { email: "someone@test.local" });
      await createInvitation(mine.org.id, { status: "ACCEPTED" });
      const pending = await createInvitation(mine.org.id, { expiresAt: expired() });
      const find = () => OrgRepository.getValidPendingInvitationByEmail(mine.org.id, EMAIL);

      expect(await find()).toBeNull();

      await prisma.orgInvitation.update({
        where: { id: pending.id },
        data: { expiresAt: new Date(Date.now() + DAY) },
      });
      expect(await find()).toMatchObject({ id: pending.id });
    });

    it("getPendingInvitationsByEmail은 유효한 초대를 밴드 정보와 함께 최신순으로 반환한다", async () => {
      const third = await createOrg();
      const fourth = await createOrg();
      const older = await createInvitation(mine.org.id, { createdAt: at(1) });
      const newer = await createInvitation(other.org.id, { createdAt: at(2) });
      await createInvitation(third.id, { expiresAt: expired() });
      await createInvitation(fourth.id, { status: "CANCELLED" });
      await createInvitation(mine.org.id, { email: "someone@test.local" });

      const invitations = await OrgRepository.getPendingInvitationsByEmail(EMAIL);

      expect(invitations.map((i) => i.id)).toEqual([newer.id, older.id]);
      expect(invitations[0].org).toMatchObject({ id: other.org.id });
    });

    it("getPendingInvitationsByOrg는 해당 밴드의 PENDING을 만료된 것까지 최신순으로 반환한다", async () => {
      const old = await createInvitation(mine.org.id, { expiresAt: expired(), createdAt: at(1) });
      const recent = await createInvitation(mine.org.id, {
        email: "new@test.local",
        createdAt: at(2),
      });
      await createInvitation(mine.org.id, { status: "ACCEPTED" });
      await createInvitation(other.org.id);

      const invitations = await OrgRepository.getPendingInvitationsByOrg(mine.org.id);

      expect(invitations.map((i) => i.id)).toEqual([recent.id, old.id]);
    });
  });

  describe("초대 상태 변경", () => {
    it("markExpiredInvitations는 해당 밴드와 이메일의 만료된 PENDING만 EXPIRED로 바꾼다", async () => {
      const target = await createInvitation(mine.org.id, { expiresAt: expired() });
      const valid = await createInvitation(mine.org.id, { email: "valid@test.local" });
      const otherEmail = await createInvitation(mine.org.id, {
        email: "other@test.local",
        expiresAt: expired(),
      });
      const otherOrg = await createInvitation(other.org.id, { expiresAt: expired() });
      const cancelled = await createInvitation(mine.org.id, {
        status: "CANCELLED",
        expiresAt: expired(),
      });

      await OrgRepository.markExpiredInvitations(mine.org.id, EMAIL);
      await OrgRepository.markExpiredInvitations(mine.org.id, valid.email);

      const rows = await prisma.orgInvitation.findMany();
      const status = Object.fromEntries(rows.map((r) => [r.id, r.status]));
      expect(status).toEqual({
        [target.id]: "EXPIRED",
        [valid.id]: "PENDING",
        [otherEmail.id]: "PENDING",
        [otherOrg.id]: "PENDING",
        [cancelled.id]: "CANCELLED",
      });
    });

    it("updateInvitationStatus는 대상 초대의 상태만 바꾼다", async () => {
      const target = await createInvitation(mine.org.id);
      const untouched = await createInvitation(other.org.id);

      expect(await OrgRepository.updateInvitationStatus(target.id, "ACCEPTED")).toMatchObject({
        status: "ACCEPTED",
      });
      expect(await OrgRepository.getInvitationById(untouched.id)).toMatchObject({
        status: "PENDING",
      });
    });

    it("updateInvitationStatus는 updatedAt을 갱신한다", async () => {
      const { id } = await createInvitation(mine.org.id, { updatedAt: PAST });
      const updated = await OrgRepository.updateInvitationStatus(id, "CANCELLED");
      expect(updated.updatedAt.getTime()).toBeGreaterThan(PAST.getTime());
    });

    it("상태 변경 함수는 전달받은 트랜잭션과 함께 롤백된다", async () => {
      const old = await createInvitation(mine.org.id, { expiresAt: expired() });
      const pending = await createInvitation(other.org.id);
      await expect(
        prisma.$transaction(async (tx) => {
          await OrgRepository.markExpiredInvitations(mine.org.id, EMAIL, tx);
          await OrgRepository.updateInvitationStatus(pending.id, "ACCEPTED", tx);
          expect(await tx.orgInvitation.count({ where: { status: "PENDING" } })).toBe(0);
          throw new Error("rollback");
        }),
      ).rejects.toThrow("rollback");
      expect(await OrgRepository.getInvitationById(old.id)).toMatchObject({ status: "PENDING" });
      expect(await OrgRepository.getInvitationById(pending.id)).toMatchObject({
        status: "PENDING",
      });
    });

    it("markInvitationEmailSent는 발송 시각을 기록한다", async () => {
      const { id } = await createInvitation(mine.org.id);
      await OrgRepository.markInvitationEmailSent(id);
      const saved = await OrgRepository.getInvitationById(id);
      expect(saved?.emailSentAt).toBeInstanceOf(Date);
    });
  });

  describe("사용자 조회", () => {
    it("getProfileById는 프로필을 반환하고, 없으면 null이다", async () => {
      expect(await OrgRepository.getProfileById(mine.owner.id)).toMatchObject({ name: "오너" });
      expect(await OrgRepository.getProfileById(randomUUID())).toBeNull();
    });

    it("findUserIdByEmail은 auth.users에서 이메일이 정확히 같은 사용자를 찾는다", async () => {
      expect(await OrgRepository.findUserIdByEmail(mine.owner.email)).toBe(mine.owner.id);
      expect(await OrgRepository.findUserIdByEmail(mine.owner.email.toUpperCase())).toBeNull();
      expect(await OrgRepository.findUserIdByEmail("none@test.local")).toBeNull();
    });
  });
});
