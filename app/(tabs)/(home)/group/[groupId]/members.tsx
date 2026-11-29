import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useGroupMembers } from '../../../../../src/hooks/useGroupMembers';
import { useGroups } from '../../../../../src/hooks/useGroups';
import { useCatalogScope } from '../../../../../src/hooks/useCatalogScope';
import {
  backfillMemberEmails,
  createInvite,
  revokeInvite,
  setMemberSuspended,
  type PendingInvite,
} from '../../../../../src/services/groups';
import { useNetworkStatus } from '../../../../../src/hooks/useNetworkStatus';
import { useAuthStore } from '../../../../../src/store/authStore';
import { ConfirmDialog } from '../../../../../src/components/ConfirmDialog';
import { PromptDialog } from '../../../../../src/components/PromptDialog';
import { RowMenuButton } from '../../../../../src/components/RowMenuButton';
import { useGroupInvites } from '../../../../../src/hooks/useGroupInvites';
import { useSharedLists } from '../../../../../src/hooks/useSharedLists';
import { buildInviteMessage } from '../../../../../src/utils/inviteMessage';
import { INVITE_VALID_DAYS } from '../../../../../src/config/invites';
import { withBusy } from '../../../../../src/utils/withBusy';
import type { GroupMember } from '../../../../../src/data/types';

export default function GroupMembersScreen() {
  const { groupId, invite: autoInvite } = useLocalSearchParams<{ groupId: string; invite?: string }>();
  const { isConnected } = useNetworkStatus();
  const { members, loading } = useGroupMembers(groupId);
  const { groups } = useGroups();
  useCatalogScope(groupId);
  const currentUid = useAuthStore((state) => state.user?.uid);
  const [revealedUid, setRevealedUid] = useState<string | null>(null);
  const group = groups.find((g) => g.id === groupId);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingSuspend, setPendingSuspend] = useState<GroupMember | null>(null);
  const [enteringEmail, setEnteringEmail] = useState(false);
  const [pendingRevoke, setPendingRevoke] = useState<PendingInvite | null>(null);
  const {
    invites,
    loading: invitesLoading,
    refresh: refreshInvites,
  } = useGroupInvites(groupId);

  // Arriving straight from a share: the circle was created a moment ago and is
  // empty. The ref keeps it to the opening — without it, closing the prompt and
  // coming back to this screen would reopen it every time.
  const autoInviteOpened = useRef(false);
  useEffect(() => {
    if (autoInvite !== '1' || autoInviteOpened.current) return;
    autoInviteOpened.current = true;
    setEnteringEmail(true);
  }, [autoInvite]);

  const applyRevoke = async (invite: PendingInvite) => {
    setError(null);
    try {
      // Through the refresh as well, so the row goes when the spinner does.
      await withBusy('Meghívó visszavonása…', async () => {
        await revokeInvite(invite.code);
        await refreshInvites();
      });
    } catch (e: any) {
      setError(e?.message ?? 'Nem sikerült visszavonni a meghívót.');
    }
  };

  const isOwner = !!currentUid && group?.ownerId === currentUid;

  // A circle can now hold more than one list — sharing an occasional list into
  // an existing circle is the whole point of reusing one. Suspension works on
  // the circle, not the list, so it closes all of them at once; naming them is
  // the difference between an informed decision and a surprise.
  const circleLists = useSharedLists(groups).filter((list) => list.groupId === groupId);
  const sharedListNames = circleLists.map((list) => list.name).join(', ') || 'a csoport listái';

  // Members who joined before member docs carried an email have none stored.
  // The owner opening this screen is the natural moment to repair that, so it
  // happens silently here instead of behind a one-off maintenance button.
  // The ref keeps it to a single attempt per visit — members whose account
  // genuinely has no email stay null, and would otherwise retrigger forever.
  const backfillAttempted = useRef(false);
  useEffect(() => {
    if (backfillAttempted.current) return;
    if (!isOwner || !isConnected || members.length === 0) return;
    if (!members.some((member) => !member.email)) return;
    backfillAttempted.current = true;
    backfillMemberEmails(groupId).catch(() => undefined);
  }, [isOwner, isConnected, members, groupId]);

  const applySuspension = async (member: GroupMember) => {
    setError(null);
    try {
      await withBusy(member.suspended ? 'Visszaengedélyezés…' : 'Felfüggesztés…', () =>
        setMemberSuspended(groupId, member.uid, !member.suspended)
      );
    } catch (e: any) {
      setError(e?.message ?? 'Nem sikerült módosítani a tag állapotát.');
    }
  };

  /**
   * Also the resend from a pending row: createInvite hands back the address's
   * open invite with its week restarted, so the same link simply goes out
   * again. Should it have expired in the meantime, a fresh one goes instead.
   */
  const handleInvite = async (email: string, { resend = false }: { resend?: boolean } = {}) => {
    setError(null);
    setNotice(null);
    try {
      // Refresh before sharing: the share sheet suspends this screen, and the
      // invitee should already be in the list when it comes back. The share
      // sheet itself comes after the spinner, which would otherwise sit on
      // the screen for as long as the person takes to pick an app.
      const { code, reused } = await withBusy(
        resend ? 'Meghívó újraküldése…' : 'Meghívó készítése…',
        async () => {
          const created = await createInvite(groupId, email);
          await refreshInvites();
          return created;
        }
      );
      // Said before the share sheet covers the screen, so it is there when the
      // sheet closes: the same code went out again, not a second invite.
      if (resend) {
        setNotice(`${email} meghívója újra érvényes ${INVITE_VALID_DAYS} napig.`);
      } else if (reused) {
        setNotice(
          `${email} már kapott meghívót. Ugyanazt a kódot küldöd újra, és ${INVITE_VALID_DAYS} napig újra érvényes.`
        );
      }
      const groupName = group?.name ?? 'a csoportomhoz';
      await Share.share({ message: buildInviteMessage(groupName, code) });
    } catch (e: any) {
      setError(e?.message ?? 'Nem sikerült meghívót létrehozni.');
    }
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Tagok' }} />

      {!loading && !invitesLoading && members.length === 0 && invites.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>Még nincsenek tagok.</Text>
        </View>
      ) : (
        <FlatList
          data={members}
          keyExtractor={(item) => item.uid}
          renderItem={({ item }) => {
            const revealed = revealedUid === item.uid;
            return (
              <Pressable
                style={styles.memberRow}
                onPress={() => setRevealedUid(revealed ? null : item.uid)}
              >
                <View style={styles.memberTextColumn}>
                  <Text style={[styles.memberName, item.suspended && styles.memberNameSuspended]}>
                    {item.displayName || 'Névtelen'}
                    {item.uid === currentUid ? <Text style={styles.selfTag}> (én)</Text> : null}
                  </Text>
                  {revealed ? (
                    <Text style={styles.memberEmail}>
                      {item.email ?? 'Nincs elmentve e-mail cím ehhez a taghoz.'}
                    </Text>
                  ) : null}
                </View>

                <Text style={[styles.memberRole, item.suspended && styles.memberRoleSuspended]}>
                  {item.suspended ? 'felfüggesztve' : item.role === 'owner' ? 'tulajdonos' : 'tag'}
                </Text>

                {/* The owner can't suspend themselves — that would lock the group's only admin out. */}
                {isOwner && item.uid !== currentUid ? (
                  <View style={styles.rowMenu}>
                    <RowMenuButton
                      items={[
                        item.suspended
                          ? {
                              key: 'reinstate',
                              icon: 'person-add-outline',
                              label: 'Visszaengedélyezés',
                              onPress: () => setPendingSuspend(item),
                              disabled: !isConnected,
                            }
                          : {
                              key: 'suspend',
                              icon: 'person-remove-outline',
                              label: 'Felfüggesztés',
                              onPress: () => setPendingSuspend(item),
                              destructive: true,
                              disabled: !isConnected,
                            },
                      ]}
                    />
                  </View>
                ) : (
                  // Holds the ⋮'s place, so the roles line up with the rows
                  // that have one, the invites below included.
                  <View style={[styles.rowMenu, styles.rowMenuSpacer]} />
                )}
              </Pressable>
            );
          }}
          /* Outstanding invites sit under the real members, muted: they are
             people the group is waiting on, not people who can see anything
             yet. Rendered as a footer so they share the list's scrolling.
             They come from a callable that can take a few seconds on a cold
             start, so a spinner holds their place until then. */
          ListFooterComponent={
            invitesLoading ? (
              <View style={styles.invitesLoading}>
                <ActivityIndicator color="#4A90D9" accessibilityLabel="Meghívottak betöltése" />
              </View>
            ) : invites.length === 0 ? null : (
              <View>
                {invites.map((invite) => {
                  const canRevoke = isOwner || (!!currentUid && invite.createdBy === currentUid);
                  return (
                    <View key={invite.code} style={styles.memberRow}>
                      <View style={styles.memberTextColumn}>
                        <Text style={styles.pendingEmail}>{invite.email}</Text>
                      </View>
                      <Text style={styles.pendingStatus}>
                        {invite.status === 'awaiting-verification'
                          ? 'visszaigazolásra vár'
                          : 'meghívva'}
                      </Text>
                      <View style={styles.rowMenu}>
                        <RowMenuButton
                          items={[
                            // Any member can resend, as any member can invite.
                            {
                              key: 'resend',
                              icon: 'paper-plane-outline',
                              label: 'Újraküldés',
                              onPress: () => handleInvite(invite.email, { resend: true }),
                              disabled: !isConnected,
                            },
                            // Whoever sent it may withdraw it as well as the
                            // owner: any member can invite, so any member can
                            // mistype an address.
                            ...(canRevoke
                              ? [
                                  {
                                    key: 'revoke',
                                    icon: 'close-circle-outline' as const,
                                    label: 'Visszavonás',
                                    onPress: () => setPendingRevoke(invite),
                                    destructive: true,
                                    disabled: !isConnected,
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )
          }
        />
      )}

      {!isConnected ? (
        <Text style={styles.error}>Nincs internetkapcsolat — a meghívó készítéséhez kapcsolat kell.</Text>
      ) : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        style={styles.inviteButton}
        onPress={() => setEnteringEmail(true)}
        disabled={!isConnected}
      >
        <Text style={styles.inviteButtonLabel}>+ Tag meghívása</Text>
      </Pressable>

      <ConfirmDialog
        visible={!!pendingRevoke}
        title="Meghívó visszavonása"
        message={`A(z) "${pendingRevoke?.email}" címre szóló meghívó érvénytelenné válik. Ha már elküldted a kódot, az többé nem lesz beváltható.`}
        confirmLabel="Visszavonás"
        destructive
        onCancel={() => setPendingRevoke(null)}
        onConfirm={() => {
          if (pendingRevoke) applyRevoke(pendingRevoke);
          setPendingRevoke(null);
        }}
      />

      <PromptDialog
        visible={enteringEmail}
        title="Tag meghívása"
        message="Add meg a meghívott e-mail címét — ezzel jelenik meg a tagok listájában, amíg nem csatlakozik."
        placeholder="pl. anna@pelda.hu"
        email
        confirmLabel="Meghívó"
        onCancel={() => setEnteringEmail(false)}
        onConfirm={(email) => {
          setEnteringEmail(false);
          handleInvite(email);
        }}
      />

      <ConfirmDialog
        visible={!!pendingSuspend}
        title={pendingSuspend?.suspended ? 'Tag visszaengedélyezése' : 'Tag felfüggesztése'}
        message={
          pendingSuspend?.suspended
            ? `"${pendingSuspend?.displayName || 'A tag'}" újra hozzáfér a csoport listáihoz, és az app következő megnyitásakor értesül róla.`
            : `"${pendingSuspend?.displayName || 'A tag'}" nem fogja látni ennek a csoportnak egyetlen listáját sem (${sharedListNames}), amíg vissza nem engedélyezed. Az app következő megnyitásakor értesül róla, és megkapja a te e-mail címedet is, hogy jelezni tudjon.`
        }
        confirmLabel={pendingSuspend?.suspended ? 'Visszaengedélyezés' : 'Felfüggesztés'}
        destructive={!pendingSuspend?.suspended}
        onCancel={() => setPendingSuspend(null)}
        onConfirm={() => {
          if (pendingSuspend) applySuspension(pendingSuspend);
          setPendingSuspend(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyText: {
    color: '#888',
  },
  memberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    backgroundColor: 'white',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E0E0E0',
  },
  memberTextColumn: {
    flex: 1,
  },
  pendingEmail: {
    fontSize: 15,
    color: '#999',
  },
  pendingStatus: {
    fontSize: 13,
    color: '#B08A3D',
  },
  memberName: {
    fontSize: 16,
  },
  memberNameSuspended: {
    color: '#D9534F',
    textDecorationLine: 'line-through',
  },
  memberRoleSuspended: {
    color: '#D9534F',
    fontWeight: '700',
  },
  rowMenu: {
    marginLeft: 12,
  },
  // The width of RowMenuButton: its 20 pt icon plus padding.
  rowMenuSpacer: {
    width: 28,
  },
  invitesLoading: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  selfTag: {
    color: '#888',
    fontSize: 14,
  },
  memberEmail: {
    fontSize: 13,
    color: '#888',
    marginTop: 2,
  },
  memberRole: {
    fontSize: 13,
    color: '#888',
    textTransform: 'uppercase',
  },
  error: {
    color: '#D9534F',
    fontSize: 13,
    textAlign: 'center',
    padding: 12,
  },
  notice: {
    color: '#666',
    fontSize: 13,
    textAlign: 'center',
    padding: 12,
  },
  inviteButton: {
    margin: 16,
    backgroundColor: '#4A90D9',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
  },
  inviteButtonLabel: {
    color: 'white',
    fontWeight: '600',
    fontSize: 15,
  },
});
