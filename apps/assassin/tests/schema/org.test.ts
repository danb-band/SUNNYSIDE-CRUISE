import { describe, expect, it } from "vitest";
import {
  createOrgSchema,
  inviteMemberSchema,
  orgInvitationSchema,
  orgMemberSchema,
  orgSchema,
  ROLE_HIERARCHY,
  updateOrgSchema,
} from "@features/org/schema";
import { dbFields, invalidFields, UUID } from "../helpers/schema";

it("마이그레이션이 만든 기본 밴드의 ID를 허용한다", () => {
  const orgId = "00000000-0000-0000-0000-000000000001";
  const org = { ...dbFields, id: orgId, name: "밴드", slug: "default" };
  expect(invalidFields(orgSchema, org)).toEqual([]);
  expect(invalidFields(orgMemberSchema, { orgId })).not.toContain("orgId");
  expect(invalidFields(orgInvitationSchema, { orgId })).not.toContain("orgId");
  expect(invalidFields(orgSchema, { ...org, id: "default" })).toEqual(["id"]);
});

describe("org schema", () => {
  it.each(["band", "band-2", "a", "a".repeat(50)])("slug로 %s를 허용한다", (slug) => {
    expect(invalidFields(createOrgSchema, { name: "밴드", slug })).toEqual([]);
  });

  it.each(["", "Band", "밴드", "my band", "my_band", "a".repeat(51)])(
    "slug로 '%s'를 거부한다",
    (slug) => {
      expect(invalidFields(createOrgSchema, { name: "밴드", slug })).toEqual(["slug"]);
    },
  );

  it("이름은 1자 이상 100자 이하다", () => {
    const check = (name: string) => invalidFields(createOrgSchema, { name, slug: "band" });
    expect(check("")).toEqual(["name"]);
    expect(check("가".repeat(100))).toEqual([]);
    expect(check("가".repeat(101))).toEqual(["name"]);
  });

  it("수정은 이름만 받고 slug는 버린다", () => {
    expect(updateOrgSchema.parse({ name: "개명", slug: "new" })).toEqual({ name: "개명" });
    expect(updateOrgSchema.parse({})).toEqual({});
    expect(invalidFields(updateOrgSchema, { name: "" })).toEqual(["name"]);
  });

  it("DB 응답은 공통 필드까지 있어야 한다", () => {
    expect(invalidFields(orgSchema, { ...dbFields, name: "밴드", slug: "band" })).toEqual([]);
    expect(invalidFields(orgSchema, { name: "밴드", slug: "band" })).toEqual([
      "createdAt",
      "id",
      "updatedAt",
    ]);
  });
});

describe("orgMember schema", () => {
  const member = { ...dbFields, orgId: UUID, userId: UUID };

  it("역할은 OWNER와 MEMBER뿐이다", () => {
    expect(invalidFields(orgMemberSchema, { ...member, role: "OWNER" })).toEqual([]);
    expect(invalidFields(orgMemberSchema, { ...member, role: "MEMBER" })).toEqual([]);
    expect(invalidFields(orgMemberSchema, { ...member, role: "ADMIN" })).toEqual(["role"]);
  });

  it("OWNER의 권한이 MEMBER보다 높다", () => {
    expect(ROLE_HIERARCHY.OWNER).toBeGreaterThan(ROLE_HIERARCHY.MEMBER);
  });
});

describe("초대 schema", () => {
  it("초대 입력의 역할은 MEMBER만 가능하고 생략하면 MEMBER다", () => {
    expect(inviteMemberSchema.parse({ email: "a@test.local" })).toEqual({
      email: "a@test.local",
      role: "MEMBER",
    });
    expect(invalidFields(inviteMemberSchema, { email: "a@test.local", role: "OWNER" })).toEqual([
      "role",
    ]);
    expect(invalidFields(inviteMemberSchema, { email: "not-email" })).toEqual(["email"]);
  });

  it("DB 응답은 정해진 상태만 허용한다", () => {
    const invitation = {
      ...dbFields,
      orgId: UUID,
      email: "a@test.local",
      token: "hash",
      role: "MEMBER",
      expiresAt: new Date(),
    };
    for (const status of ["PENDING", "ACCEPTED", "EXPIRED", "CANCELLED"]) {
      expect(invalidFields(orgInvitationSchema, { ...invitation, status })).toEqual([]);
    }
    expect(invalidFields(orgInvitationSchema, { ...invitation, status: "REVOKED" })).toEqual([
      "status",
    ]);
  });
});
