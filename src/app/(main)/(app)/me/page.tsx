import { PartyPopperIcon } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";

import { checkThenRead } from "@/core/lib/start-early";
import { LogoutButton } from "@/core/auth/components/logout-button";
import { TwoStepRow } from "@/core/auth/components/two-step-row";
import { SIGN_IN_SETTINGS_PATH } from "@/core/auth/second-step-paths";
import { offersTwoStep } from "@/core/auth/second-step";
import { requireMember, withSessionUserId } from "@/core/auth/server";
import { can } from "@/core/permissions";
import { EditableRecord } from "@/core/ui/composites/editable-record";
import { PageHeader } from "@/core/ui/composites/page-header";
import { OnboardingSteps } from "@/core/notifications/components/me-lazy";
import { NotificationsRow } from "@/core/notifications/components/notifications-row";
import { readPushEnv } from "@/core/notifications/env";
import { readOwnOnboarding } from "@/core/notifications/onboarding";
import { isIOS } from "@/core/notifications/push/browser";
import { deviceRowsOf } from "@/core/notifications/push/device-list";
import { listOwnPushSubscriptions } from "@/core/notifications/push/subscriptions";
import { PersonAvatar } from "@/core/ui/composites/person-avatar";
import { SettingRow } from "@/core/ui/composites/setting-row";
import { Card, CardContent } from "@/core/ui/primitives/card";
import { Separator } from "@/core/ui/primitives/separator";
import { formatIST, systemClock } from "@/core/time";
import { displayName } from "@/core/lib/display-name";
import { ROLE_LABELS } from "@/core/lib/role-labels";
import {
  getOwnMember,
  listDirectoryOf,
  listOwnFreelancers,
  NAME_MAX_LENGTH,
  PHONE_MAX_LENGTH,
  updateOwnProfile,
} from "@/modules/team";
import { AvatarEditor } from "@/modules/team/components/avatar-editor";

import { GUIDE_LINE, ME_DESCRIPTION } from "./copy";
import { FreelancerRow, ProfileRow, ReloadRow, ThemeRow } from "./rows";

export const metadata: Metadata = { title: "Me" };

/**
 * Me (PRODUCT §4.7; the short version, owner 22 Dec 2026, "Me = B"): a name and a value on each row,
 * and the rest one tap in. In this order, for every role:
 * 1. **who you are**: the photo, the name and the role. A tap opens "Your profile": the sign-in
 *    email, the phone, Edit profile (`EditableRecord`, task 2.9) and the photo (`AvatarEditor`, 3.3);
 * 2. **Attendance** and **Claims**, whoever marks attendance (5B decisions 3 and 7);
 * 3. **Your freelancers** (ADR-0013, an Admin or a Crew member who coordinates one): their name and a
 *    tap to call. The name opens what they do, since when, and the number itself;
 * 4. **Notifications** says how this device stands. A tap opens this device, your devices and the test
 *    push (5.2, 5.5). **Two-step sign-in** (the Owner and Admins, ADR-0019) says whether it is on for
 *    them; the Owner's opens its switch in Settings, an Admin turns their own on or off (`TwoStepRow`).
 *    **Theme** is Light, Dark or System;
 * 5. **How MaxOff works** (6b.14), **Your information** (docs/PRIVACY.md) and **Reload app**;
 * 6. **Sign out of this device**, last (kickoff 3b decision 1: it lives here only): a red outline,
 *    never solid, since nothing is destroyed, with its confirmation;
 * 7. the **version**, small and muted, at the very bottom (`NEXT_PUBLIC_APP_VERSION`: the release tag
 *    in production, `staging · 36b4b95` on staging; `core/lib/app-version.ts`).
 *
 * An accepted invite lands here with `?welcome=1` (WORKFLOWS §1a) to check the name and add a phone,
 * so there the profile stays open on the page; and, for a member who joined after 5.5 shipped, the
 * walkthrough that gets notifications working (owner decisions 2026-10-03, 3 and 4); their every
 * sign-in lands here again until they finish it or tap Later (owner 2026-10-06).
 */
export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  // The profile row and the freelancers the member looks after (ADR-0013, 4C) start with the
  // session read, not after it (ARCHITECTURE §19).
  const [viewer, [{ welcome }, own, spells, subscriptions]] = await checkThenRead(
    requireMember(),
    Promise.all([
      searchParams,
      withSessionUserId(getOwnMember),
      listOwnFreelancers(),
      listOwnPushSubscriptions(),
    ]),
  );
  const push = readPushEnv();
  const publicKey = push.mode === "on" ? push.publicKey : null;
  const endpoints = subscriptions
    .filter((row) => row.disabledReason === null)
    .map((row) => row.endpoint);
  // Only the current ones: the directory names a freelancer to their current coordinator (Kickoff 4
  // decision 21), and the reason for a change is never here (4A review S4).
  const freelancers = spells.filter((spell) => spell.toAt === null);
  // perf: sequential. Their names need their ids; most people coordinate nobody, and then
  // nothing more is read.
  const people =
    freelancers.length > 0 ? await listDirectoryOf(freelancers.map((row) => row.memberId)) : [];
  const isWelcome = welcome === "1";
  // perf: sequential, and only on the welcome screen: whether this new joiner has a walkthrough
  // (members who joined before 5.5 never do), and whether the request came from an iPhone.
  const onboarding = isWelcome ? await readOwnOnboarding() : null;
  const walkthrough =
    onboarding !== null && (!onboarding.finished || onboarding.finishedVia === "test")
      ? { finished: onboarding.finished, ios: isIOS((await headers()).get("user-agent") ?? "", 0) }
      : null;

  const role = viewer.jobTitle
    ? `${ROLE_LABELS[viewer.role]} · ${viewer.jobTitle}`
    : ROLE_LABELS[viewer.role];
  const person = {
    id: viewer.id,
    name: viewer.name,
    avatarFileId: own?.avatarFileId ?? null,
  };
  const profile = (
    <>
      <EditableRecord
        title="Profile"
        subject="self"
        editLabel="Edit profile"
        savedMessage="Profile saved"
        onSave={updateOwnProfile}
        header={
          <div className="flex min-w-0 items-start gap-3">
            {/* The shared photo at 64 px, its 512 px preview (V5b-D). */}
            <PersonAvatar person={person} size={64} eager />
            <div className="flex min-w-0 flex-col" data-slot="me-identity-text">
              <p className="text-base font-semibold break-words">{viewer.name}</p>
              {isWelcome ? <p className="text-muted-foreground">{role}</p> : null}
              <p className="text-muted-foreground break-all" data-slot="me-email">
                {viewer.email}
              </p>
              {/* W4: only the people whose sign-in the Owner changes read this. */}
              {viewer.role === "owner" ? null : (
                <p className="text-muted-foreground text-xs">
                  The Owner changes your sign-in email.
                </p>
              )}
            </div>
          </div>
        }
        fields={[
          {
            name: "fullName",
            label: "Full name",
            noun: "name",
            value: own?.fullName ?? viewer.name,
            hideInRead: true,
            input: { autoComplete: "name", maxLength: NAME_MAX_LENGTH, required: true },
          },
          {
            name: "phone",
            label: "Phone",
            noun: "phone number",
            value: own?.phone ?? null,
            hint: "A work contact, visible to the Owner and Admins.",
            input: {
              type: "tel",
              autoComplete: "tel",
              inputMode: "tel",
              maxLength: PHONE_MAX_LENGTH,
            },
          },
        ]}
      />
      <AvatarEditor hasAvatar={Boolean(own?.avatarFileId)} />
    </>
  );

  return (
    <>
      <PageHeader
        title={isWelcome ? `Welcome, ${displayName(viewer.name)}` : "Me"}
        description={isWelcome ? WELCOME_LINE : ME_DESCRIPTION}
        // The welcome line is the one thing here a phone genuinely needs to be told; the rest
        // of the screen says what it is (ARCHITECTURE §14.1).
        {...(isWelcome ? { help: WELCOME_LINE } : {})}
      />
      <div className="flex flex-col gap-4">
        {isWelcome ? (
          <Card data-slot="welcome" className="bg-muted/40">
            <CardContent className="flex items-start gap-3 text-sm">
              <PartyPopperIcon className="text-foreground mt-0.5 size-5 shrink-0" aria-hidden />
              <p>
                Your password is set and you are signed in as{" "}
                <span className="font-medium break-all">{viewer.email}</span>. From now on, sign in
                with that email and your password
                {own?.twoStep ? ", then the code from your authenticator app" : ""}.
              </p>
            </CardContent>
          </Card>
        ) : null}

        {walkthrough ? (
          <OnboardingSteps
            publicKey={publicKey}
            endpoints={endpoints}
            ios={walkthrough.ios}
            finished={walkthrough.finished}
          />
        ) : null}

        {/* 1. Who you are. The welcome asks for the name and the phone, so it is open there. */}
        {isWelcome ? (
          <Card data-slot="me-identity">
            <CardContent className="flex flex-col gap-3 text-sm">{profile}</CardContent>
          </Card>
        ) : (
          <Card className="gap-0 py-0">
            <ProfileRow
              photo={<PersonAvatar person={person} size={40} eager />}
              name={viewer.name}
              role={role}
            >
              {profile}
            </ProfileRow>
          </Card>
        )}

        {/* 2. Attendance and Claims: whoever marks attendance (Admins and Crew). */}
        {can(viewer.role, "attendance.self") ? (
          <Card className="gap-0 py-0" data-slot="me-pages">
            <SettingRow href="/leave" slot="me-leave-link" title="Attendance" />
            <Separator />
            <SettingRow href="/leave/extra-work" slot="me-work-link" title="Claims" />
          </Card>
        ) : null}

        {/* 3. Your freelancers: whoever coordinates one. */}
        {freelancers.length > 0 ? (
          <section
            data-slot="me-freelancers"
            aria-labelledby="me-freelancers-title"
            className="flex flex-col gap-2"
          >
            <h2 id="me-freelancers-title" className="text-group font-semibold">
              Your freelancers
            </h2>
            <Card className="divide-border gap-0 divide-y py-0">
              {freelancers.map((row) => {
                const one = people.find((candidate) => candidate.id === row.memberId);
                const deactivated = one?.status === "deactivated";
                const since = `since ${formatIST(row.fromAt, "d MMM yyyy")}`;
                return (
                  <FreelancerRow
                    key={row.memberId}
                    name={one?.fullName ?? "A freelancer"}
                    about={`${one?.jobTitle ? `${one.jobTitle} · ` : ""}${deactivated ? "deactivated for now" : since}`}
                    phone={one?.phone ?? null}
                    deactivated={deactivated}
                  />
                );
              })}
            </Card>
          </section>
        ) : null}

        {/* 4. How MaxOff is set up for them. */}
        <Card className="gap-0 py-0" data-slot="me-settings">
          <NotificationsRow
            publicKey={publicKey}
            endpoints={endpoints}
            devices={deviceRowsOf(subscriptions, systemClock())}
          />
          {offersTwoStep(viewer.role) ? (
            <>
              <Separator />
              {can(viewer.role, "settings.manage") ? (
                <SettingRow
                  slot="me-two-step"
                  title="Two-step sign-in"
                  value={own?.twoStep ? "On" : "Off"}
                  href={SIGN_IN_SETTINGS_PATH}
                />
              ) : (
                <TwoStepRow on={own?.twoStep === true} offered={own?.twoStepOffered === true} />
              )}
            </>
          ) : null}
          <Separator />
          <ThemeRow />
        </Card>

        {/* 5. Help. */}
        <Card className="gap-0 py-0" data-slot="me-help">
          <SettingRow
            href="/me/guide"
            slot="me-guide-link"
            title="How MaxOff works"
            value={GUIDE_LINE}
          />
          <Separator />
          <SettingRow href="/me/privacy" slot="me-privacy-link" title="Your information" />
          <Separator />
          <ReloadRow />
        </Card>

        {/* 6. Sign out, last: a red outline (nothing is destroyed), behind its confirmation. */}
        <div data-slot="me-sign-out-row">
          <LogoutButton />
        </div>

        {/* 7. The version, at the very bottom: what to read out when asking for help. */}
        <p className="text-muted-foreground text-xs" data-slot="app-version">
          Version <span className="tabular-nums">{APP_VERSION}</span>
        </p>
      </div>
    </>
  );
}

const WELCOME_LINE = "You're in. Check your name, add a phone number, and you're set.";

/** Inlined at build time (`next.config.ts`). */
const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "local";
