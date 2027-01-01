import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@libs/prisma/client";
import OrgRepository from "@features/org/repository";
import OrgService, { assertOrgMember } from "@features/org/service";
import { expectRejectedWithoutChange, resetDb } from "../helpers/db";
import {
  type Band,
  createBand,
  createComment,
  createPlayer,
  createSong,
  createUser,
  joinBand,
  PAST,
} from "../helpers/factories";

const NOT_MEMBER = "이 밴드의 멤버가 아닙니다.";
const OWNER_ONLY = "OWNER 이상의 권한이 필요합니다.";
const roleOf = async (orgId: string, userId: string) =>
  (await prisma.orgMember.findUnique({ where: { orgId_userId: { orgId, userId } } }))?.role;
const findInvitation = (id: string) => prisma.orgInvitation.findUniqueOrThrow({ where: { id } });

describe("OrgService", () => {
  let mine: Band;
  let other: Band;
  let member: { id: string; email: string };

  beforeEach(async () => {
    await resetDb();
    mine = await createBand();
    other = await createBand();
    member = await joinBand(mine);
  });
  afterEach(() => vi.restoreAllMocks());

  describe("권한", () => {
    it("assertOrgMember는 멤버십과 최소 역할을 확인한다", async () => {
      const { org, owner } = mine;
      await expect(assertOrgMember(member.id, org.id)).resolves.toBeUndefined();
      await expect(assertOrgMember(owner.id, org.id, "OWNER")).resolves.toBeUndefined();
      await expect(assertOrgMember(owner.id, org.id, "MEMBER")).resolves.toBeUndefined();
      await expect(assertOrgMember(member.id, org.id, "OWNER")).rejects.toThrow(OWNER_ONLY);
      await expect(assertOrgMember(other.owner.id, org.id)).rejects.toThrow(NOT_MEMBER);
    });

    const guest = { email: "guest@test.local", role: "MEMBER" as const };
    describe.each<[string, (actorId: string) => Promise<unknown>]>([
      ["updateOrg", (actor) => OrgService.updateOrg(mine.org.id, actor, { name: "침범" })],
      ["hardDeleteOrg", (actor) => OrgService.hardDeleteOrg(mine.org.id, actor)],
      ["inviteMember", (actor) => OrgService.inviteMember(mine.org.id, actor, guest)],
      [
        "cancelInvitation",
        (actor) => OrgService.cancelInvitation(randomUUID(), mine.org.id, actor),
      ],
      ["getPendingInvitations", (actor) => OrgService.getPendingInvitations(mine.org.id, actor)],
      [
        "updateMemberRole",
        (actor) => OrgService.updateMemberRole(mine.org.id, member.id, actor, "OWNER"),
      ],
      ["removeMember", (actor) => OrgService.removeMember(mine.org.id, member.id, actor)],
    ])("%s", (_name, run) => {
      it("비멤버와 일반 멤버를 거부한다", async () => {
        await expectRejectedWithoutChange(() => run(other.owner.id), NOT_MEMBER);
        await expectRejectedWithoutChange(() => run(member.id), OWNER_ONLY);
      });
    });
  });

  describe("밴드 조회", () => {
    it("getOrgById는 없으면 null, getOrgBySlug는 없으면 실패한다", async () => {
      expect(await OrgService.getOrgById(mine.org.id)).toMatchObject({ id: mine.org.id });
      expect(await OrgService.getOrgById(randomUUID())).toBeNull();
      expect(await OrgService.getOrgBySlug(mine.org.slug)).toMatchObject({ id: mine.org.id });
      await expect(OrgService.getOrgBySlug("none")).rejects.toThrow("밴드를 찾을 수 없습니다.");
    });

    it("getUserOrgs는 가입한 밴드만 반환한다", async () => {
      const orgs = await OrgService.getUserOrgs(member.id);
      expect(orgs.map((org) => org.id)).toEqual([mine.org.id]);
    });

    it("곡과 일정이 속한 밴드의 id를 반환하고, 없으면 null이다", async () => {
      expect(await OrgService.getOrgIdBySongId(mine.song.id)).toBe(mine.org.id);
      expect(await OrgService.getOrgIdByEvent(mine.event.id)).toBe(mine.org.id);
      expect(await OrgService.getOrgIdBySongId(randomUUID())).toBeNull();
      expect(await OrgService.getOrgIdByEvent(randomUUID())).toBeNull();
    });

    it("getOrgMembers는 멤버에게만 목록을 보여준다", async () => {
      const members = await OrgService.getOrgMembers(mine.org.id, member.id);
      expect(members.map((m) => m.userId).sort()).toEqual([mine.owner.id, member.id].sort());
      await expect(OrgService.getOrgMembers(mine.org.id, other.owner.id)).rejects.toThrow(
        NOT_MEMBER,
      );
    });

    it("getOrgRole은 역할을 반환하고, 비멤버면 null이다", async () => {
      expect(await OrgService.getOrgRole(mine.org.id, mine.owner.id)).toBe("OWNER");
      expect(await OrgService.getOrgRole(mine.org.id, member.id)).toBe("MEMBER");
      expect(await OrgService.getOrgRole(mine.org.id, other.owner.id)).toBeNull();
    });

    it("getProfileById는 프로필을 반환한다", async () => {
      expect(await OrgService.getProfileById(member.id)).toMatchObject({ name: "멤버" });
    });
  });

  describe("createOrg", () => {
    const input = { name: "새 밴드", slug: "new-band" };

    it("밴드를 만들고 만든 사람을 OWNER로 등록한다", async () => {
      const org = await OrgService.createOrg(member.id, input);
      expect(org).toMatchObject(input);
      expect(await roleOf(org.id, member.id)).toBe("OWNER");
    });

    it("이미 사용 중인 slug는 거부한다", async () => {
      await expectRejectedWithoutChange(
        () => OrgService.createOrg(member.id, { name: "새 밴드", slug: mine.org.slug }),
        "이미 사용 중인 slug입니다.",
      );
    });

    it("OWNER 등록에 실패하면 밴드도 만들지 않는다", async () => {
      vi.spyOn(OrgRepository, "addMember").mockRejectedValueOnce(new Error("fail"));
      await expectRejectedWithoutChange(() => OrgService.createOrg(member.id, input), "fail");
    });

    it("형식에 맞지 않는 이름과 slug는 저장하지 않는다", async () => {
      for (const invalid of [
        { ...input, name: "" },
        { ...input, slug: "잘못된 SLUG" },
      ]) {
        await expectRejectedWithoutChange(
          () => OrgService.createOrg(member.id, invalid),
          "밴드 이름이나 슬러그의 형식이 올바르지 않습니다.",
        );
      }
    });
  });

  describe("updateOrg", () => {
    it("OWNER가 이름을 바꾼다", async () => {
      await OrgService.updateOrg(mine.org.id, mine.owner.id, { name: "개명" });
      expect(await OrgService.getOrgById(mine.org.id)).toMatchObject({ name: "개명" });
    });

    it("빈 이름은 저장하지 않는다", async () => {
      await expectRejectedWithoutChange(
        () => OrgService.updateOrg(mine.org.id, mine.owner.id, { name: "" }),
        "밴드 이름의 형식이 올바르지 않습니다.",
      );
    });
  });

  describe("hardDeleteOrg", () => {
    const fill = async ({ org, owner, season, song, event }: Band) => {
      const deleted = await createSong(season.id, owner.id, { deletedAt: PAST });
      await createPlayer(song.id, owner.id);
      await createComment(deleted.id, owner.id);
      await prisma.songLike.create({ data: { songId: song.id, userId: owner.id } });
      await prisma.calendarEventSong.create({ data: { eventId: event.id, songId: song.id } });
      await prisma.calendarEventRsvp.create({
        data: { eventId: event.id, userId: owner.id, status: "ATTENDING" },
      });
      await OrgRepository.createInvitation(org.id, "guest@test.local", "MEMBER");
    };

    it("밴드의 모든 데이터를 지우고 다른 밴드의 데이터는 남긴다", async () => {
      await fill(mine);
      await fill(other);

      await OrgService.hardDeleteOrg(mine.org.id, mine.owner.id);

      expect((await prisma.org.findMany()).map((org) => org.id)).toEqual([other.org.id]);
      const counts = await Promise.all([
        prisma.orgMember.count(),
        prisma.orgInvitation.count(),
        prisma.season.count(),
        prisma.player.count(),
        prisma.comment.count(),
        prisma.songLike.count(),
        prisma.calendarEvent.count(),
        prisma.calendarEventSong.count(),
        prisma.calendarEventRsvp.count(),
      ]);
      expect(counts).toEqual(counts.map(() => 1));
      expect(await prisma.song.count()).toBe(2);
      // 계정은 밴드에 속하지 않으므로 지우지 않는다.
      expect(await prisma.profile.count()).toBe(3);
    });

    it("마지막 단계에서 실패하면 앞서 지운 것까지 되돌린다", async () => {
      await fill(mine);
      vi.spyOn(OrgRepository, "hardDeleteOrg").mockRejectedValueOnce(new Error("fail"));
      await expectRejectedWithoutChange(
        () => OrgService.hardDeleteOrg(mine.org.id, mine.owner.id),
        "fail",
      );
    });
  });

  describe("멤버 관리", () => {
    it("OWNER는 다른 사람의 역할을 바꿀 수 있지만 자신의 역할은 바꿀 수 없다", async () => {
      const { org, owner } = mine;
      await OrgService.updateMemberRole(org.id, member.id, owner.id, "OWNER");
      expect(await roleOf(org.id, member.id)).toBe("OWNER");
      await OrgService.updateMemberRole(org.id, owner.id, member.id, "MEMBER");
      expect(await roleOf(org.id, owner.id)).toBe("MEMBER");
      await expectRejectedWithoutChange(
        () => OrgService.updateMemberRole(org.id, member.id, member.id, "MEMBER"),
        "자신의 역할은 변경할 수 없습니다.",
      );
    });

    it("OWNER는 일반 멤버만 제거할 수 있고 그 사람의 파트는 남는다", async () => {
      const coOwner = await joinBand(mine, "OWNER");
      await createPlayer(mine.song.id, member.id);

      await OrgService.removeMember(mine.org.id, member.id, mine.owner.id);

      expect(await roleOf(mine.org.id, member.id)).toBeUndefined();
      expect(await prisma.player.count({ where: { deletedAt: null } })).toBe(1);
      await expectRejectedWithoutChange(
        () => OrgService.removeMember(mine.org.id, coOwner.id, mine.owner.id),
        "OWNER는 제거할 수 없습니다.",
      );
    });

    it("밴드 멤버가 아닌 사람의 역할은 바꾸거나 제거할 수 없다", async () => {
      const { updateMemberRole, removeMember } = OrgService;
      const args = [mine.org.id, other.owner.id, mine.owner.id] as const;
      await expect(updateMemberRole(...args, "MEMBER")).rejects.toMatchObject({ code: "P2025" });
      // 대상이 OWNER인지는 해당 밴드의 역할로만 판단한다.
      await expect(removeMember(...args)).rejects.toMatchObject({ code: "P2025" });
      expect(await roleOf(other.org.id, other.owner.id)).toBe("OWNER");
    });

    it("일반 멤버는 탈퇴할 수 있고 그 사람의 파트는 남는다", async () => {
      await createPlayer(mine.song.id, member.id);
      await OrgService.leaveOrg(mine.org.id, member.id);
      expect(await roleOf(mine.org.id, member.id)).toBeUndefined();
      expect(await prisma.player.count({ where: { deletedAt: null } })).toBe(1);
    });

    it("OWNER는 다른 OWNER가 있어도 탈퇴할 수 없다", async () => {
      await joinBand(mine, "OWNER");
      await expectRejectedWithoutChange(
        () => OrgService.leaveOrg(mine.org.id, mine.owner.id),
        "OWNER는 밴드를 나갈 수 없습니다.",
      );
    });

    it("비멤버는 탈퇴할 수 없다", async () => {
      await expectRejectedWithoutChange(
        () => OrgService.leaveOrg(mine.org.id, other.owner.id),
        "밴드의 멤버가 아닙니다.",
      );
    });
  });

  describe("초대", () => {
    const invite = (email: string) =>
      OrgService.inviteMember(mine.org.id, mine.owner.id, { email, role: "MEMBER" });
    const expire = (id: string) =>
      prisma.orgInvitation.update({ where: { id }, data: { expiresAt: PAST } });

    describe("inviteMember", () => {
      it("이메일을 소문자로 바꾸고 공백을 지워 저장한다", async () => {
        const invitation = await invite(" Guest@Test.Local ");
        expect(await findInvitation(invitation.id)).toMatchObject({
          orgId: mine.org.id,
          email: "guest@test.local",
          role: "MEMBER",
          status: "PENDING",
        });
      });

      it("이미 멤버인 사람은 초대할 수 없지만 가입만 한 사람은 초대할 수 있다", async () => {
        await expectRejectedWithoutChange(() => invite(member.email), "이미 밴드의 멤버입니다.");
        await expect(invite(other.owner.email)).resolves.toMatchObject({
          email: other.owner.email,
        });
      });

      it("유효한 초대가 있으면 다시 초대할 수 없다", async () => {
        await invite("guest@test.local");
        await expectRejectedWithoutChange(() => invite("guest@test.local"), "ALREADY_INVITED");
      });

      it("만료된 초대는 EXPIRED로 정리하고 새로 초대한다", async () => {
        const old = await invite("guest@test.local");
        await expire(old.id);
        const renewed = await invite("guest@test.local");
        expect(await findInvitation(old.id)).toMatchObject({ status: "EXPIRED" });
        expect(await findInvitation(renewed.id)).toMatchObject({ status: "PENDING" });
      });

      it("잘못된 이메일은 저장하지 않는다", async () => {
        await expectRejectedWithoutChange(
          () => invite("not-email"),
          "이메일 형식이 올바르지 않습니다.",
        );
      });

      it("새 초대 생성에 실패하면 만료 처리도 되돌린다", async () => {
        await expire((await invite("guest@test.local")).id);
        vi.spyOn(OrgRepository, "createInvitation").mockRejectedValueOnce(new Error("fail"));
        await expectRejectedWithoutChange(() => invite("guest@test.local"), "fail");
      });
    });

    type Invitation = Awaited<ReturnType<typeof invite>>;
    type Guest = { id: string; email: string };

    describe.each<[string, (i: Invitation, guest: Guest) => Promise<unknown>]>([
      ["acceptInvitation", (i, g) => OrgService.acceptInvitation(i.token, g.id, g.email)],
      ["acceptInvitationById", (i, g) => OrgService.acceptInvitationById(i.id, g.id, g.email)],
    ])("%s", (_name, accept) => {
      let guest: Guest;
      let invitation: Invitation;

      beforeEach(async () => {
        guest = await createUser();
        invitation = await invite(guest.email);
      });

      it("MEMBER로 가입시키고 초대를 ACCEPTED로 바꾼 뒤 밴드를 반환한다", async () => {
        const unnormalized = { ...guest, email: ` ${guest.email.toUpperCase()} ` };
        expect(await accept(invitation, unnormalized)).toMatchObject({ id: mine.org.id });
        expect(await roleOf(mine.org.id, guest.id)).toBe("MEMBER");
        expect(await findInvitation(invitation.id)).toMatchObject({ status: "ACCEPTED" });
      });

      it("이미 멤버면 역할을 유지한 채 초대만 ACCEPTED로 바꾼다", async () => {
        await OrgRepository.addMember(mine.org.id, guest.id, "OWNER");
        await accept(invitation, guest);
        expect(await roleOf(mine.org.id, guest.id)).toBe("OWNER");
        expect(await findInvitation(invitation.id)).toMatchObject({ status: "ACCEPTED" });
      });

      it("초대받은 이메일이 아니면 거부한다", async () => {
        await expectRejectedWithoutChange(() => accept(invitation, other.owner), "EMAIL_MISMATCH");
      });

      it.each([
        ["ACCEPTED", "ALREADY_ACCEPTED"],
        ["CANCELLED", "REVOKED"],
        ["EXPIRED", "EXPIRED"],
      ] as const)("%s 상태면 %s로 거부한다", async (status, message) => {
        await OrgRepository.updateInvitationStatus(invitation.id, status);
        await expectRejectedWithoutChange(() => accept(invitation, guest), message);
      });

      it("기한이 지났으면 거부하고 EXPIRED로 바꾼다", async () => {
        await expire(invitation.id);
        await expect(accept(invitation, guest)).rejects.toThrow("EXPIRED");
        expect(await findInvitation(invitation.id)).toMatchObject({ status: "EXPIRED" });
        expect(await roleOf(mine.org.id, guest.id)).toBeUndefined();
      });

      it("없는 초대면 거부한다", async () => {
        const unknown = { ...invitation, id: randomUUID(), token: "unknown" };
        await expectRejectedWithoutChange(() => accept(unknown, guest), "INVALID_TOKEN");
      });

      it("초대 상태를 바꾸지 못하면 가입도 되돌린다", async () => {
        vi.spyOn(OrgRepository, "updateInvitationStatus").mockRejectedValueOnce(new Error("fail"));
        await expectRejectedWithoutChange(() => accept(invitation, guest), "fail");
      });
    });

    describe("getInvitationInfo", () => {
      const EMAIL = "guest@test.local";

      it("token이나 id로 밴드 이름을 알려주고, 로그인 전에도 조회할 수 있다", async () => {
        const { id, token } = await invite(EMAIL);
        const expected = { invitationId: id, orgName: "밴드" };
        expect(await OrgService.getInvitationInfo({ token }, EMAIL)).toEqual(expected);
        expect(await OrgService.getInvitationInfo({ id }, ` ${EMAIL.toUpperCase()} `)).toEqual(
          expected,
        );
        expect(await OrgService.getInvitationInfo({ token })).toEqual(expected);
      });

      it("다른 이메일로 로그인했거나 찾을 수 없으면 거부한다", async () => {
        const { id, token } = await invite(EMAIL);
        const get = OrgService.getInvitationInfo;
        await expect(get({ token }, member.email)).rejects.toThrow("EMAIL_MISMATCH");
        await expect(get({ id }, member.email)).rejects.toThrow("EMAIL_MISMATCH");
        await expect(get({ token: "unknown" })).rejects.toThrow("INVALID_TOKEN");
        await expect(get({})).rejects.toThrow("INVALID_TOKEN");
      });

      it.each([
        ["ACCEPTED", "ALREADY_ACCEPTED"],
        ["CANCELLED", "REVOKED"],
        ["EXPIRED", "EXPIRED"],
      ] as const)("%s 상태면 %s로 거부한다", async (status, message) => {
        const { id } = await invite(EMAIL);
        await OrgRepository.updateInvitationStatus(id, status);
        await expect(OrgService.getInvitationInfo({ id })).rejects.toThrow(message);
      });

      it("기한이 지났으면 상태를 바꾸지 않고 거부한다", async () => {
        const { id } = await invite(EMAIL);
        await expire(id);
        await expectRejectedWithoutChange(() => OrgService.getInvitationInfo({ id }), "EXPIRED");
      });
    });

    describe("cancelInvitation", () => {
      it("OWNER가 자기 밴드의 초대를 취소한다", async () => {
        const { id } = await invite("guest@test.local");
        await OrgService.cancelInvitation(id, mine.org.id, mine.owner.id);
        expect(await findInvitation(id)).toMatchObject({ status: "CANCELLED" });
      });

      it("다른 밴드의 초대는 취소할 수 없다", async () => {
        const { id } = await invite("guest@test.local");
        await expectRejectedWithoutChange(
          () => OrgService.cancelInvitation(id, other.org.id, other.owner.id),
          "유효하지 않은 초대입니다.",
        );
      });

      it("이미 수락된 초대는 취소할 수 없다", async () => {
        const { id } = await invite("guest@test.local");
        await OrgRepository.updateInvitationStatus(id, "ACCEPTED");
        await expectRejectedWithoutChange(
          () => OrgService.cancelInvitation(id, mine.org.id, mine.owner.id),
          "ALREADY_ACCEPTED",
        );
      });
    });

    it("[현재 동작] OWNER가 취소하면 EXPIRED 초대도 CANCELLED로 바뀐다", async () => {
      const { id } = await invite("guest@test.local");
      await OrgRepository.updateInvitationStatus(id, "EXPIRED");
      await OrgService.cancelInvitation(id, mine.org.id, mine.owner.id);
      expect(await findInvitation(id)).toMatchObject({ status: "CANCELLED" });
    });

    describe("cancelInvitationByInvitee", () => {
      const EMAIL = "guest@test.local";
      const cancel = OrgService.cancelInvitationByInvitee;

      it("초대받은 사람이 거절한다", async () => {
        const { id } = await invite(EMAIL);
        expect(await cancel(id, ` ${EMAIL.toUpperCase()} `)).toEqual({ orgId: mine.org.id });
        expect(await findInvitation(id)).toMatchObject({ status: "CANCELLED" });
      });

      it("다른 사람의 초대와 없는 초대는 거절할 수 없다", async () => {
        const { id } = await invite(EMAIL);
        await expectRejectedWithoutChange(() => cancel(id, member.email), "EMAIL_MISMATCH");
        await expectRejectedWithoutChange(() => cancel(randomUUID(), EMAIL), "INVALID_TOKEN");
      });

      it.each(["ACCEPTED", "CANCELLED", "EXPIRED"] as const)(
        "%s 상태의 초대는 거절할 수 없다",
        async (status) => {
          const { id } = await invite(EMAIL);
          await OrgRepository.updateInvitationStatus(id, status);
          await expectRejectedWithoutChange(() => cancel(id, EMAIL), "REVOKED");
        },
      );

      it("기한이 지났지만 아직 PENDING인 초대는 거절할 수 있다", async () => {
        const { id } = await invite(EMAIL);
        await expire(id);
        await cancel(id, EMAIL);
        expect(await findInvitation(id)).toMatchObject({ status: "CANCELLED" });
      });
    });

    it("getPendingInvitations는 OWNER에게 자기 밴드의 대기 중인 초대를 보여준다", async () => {
      const { id } = await invite("guest@test.local");
      await OrgRepository.createInvitation(other.org.id, "guest@test.local", "MEMBER");
      const invitations = await OrgService.getPendingInvitations(mine.org.id, mine.owner.id);
      expect(invitations.map((i) => i.id)).toEqual([id]);
    });

    it("getPendingInvitationsForUser는 대소문자와 관계없이 본인의 초대만 보여준다", async () => {
      const { id } = await invite("guest@test.local");
      await invite("someone@test.local");
      const invitations = await OrgService.getPendingInvitationsForUser(" GUEST@test.local ");
      expect(invitations).toMatchObject([{ id, org: { id: mine.org.id } }]);
    });

    it("markInvitationEmailSent는 발송 시각을 기록한다", async () => {
      const { id } = await invite("guest@test.local");
      await OrgService.markInvitationEmailSent(id);
      expect((await findInvitation(id)).emailSentAt).toBeInstanceOf(Date);
    });
  });
});
