"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CURRENCIES_FOR_SELECT, DEFAULT_CURRENCY, currencyLabel, sortCurrencyCodes } from "@/lib/currencies";
import { MAX_WEEKS, parseWeeks } from "@/lib/validation";

type Tab = "chores" | "expenses" | "agreement" | "house";
type Member = { id: string; userId: string; name: string; email: string; status: string; role: string; isCreator: boolean };
type House = { id: string; name: string; choreWeeks: number; creatorId: string; members: Member[] };
type Chore = { id: string; name: string; difficulty: number; doneByWeek: Record<number, string[]> };
type Txn = {
  id: string;
  from: string;
  to: string;
  fromUserId: string;
  toUserId: string;
  amount: number;
  currency: string;
  desc: string;
  date: string;
  paid: boolean;
  paidConfirmationRequested: boolean;
};
type Invite = { id: string; houseId: string; houseName: string; email: string; expiresAt: string };
type PendingInvite = { id: string; email: string; name: string | null };
type User = { id: string; name: string; email: string };
type TxnInput = { fromUserId: string; toUserId: string; amount: number; currency: string; description: string; date: string };
type AgreementFile = { fileName: string; mimeType: string; dataUrl: string; viewUrl: string; canDelete: boolean } | null;

const colors = [
  { bg: "#3B6D11", fg: "#EAF3DE" },
  { bg: "#993C1D", fg: "#FAECE7" },
  { bg: "#854F0B", fg: "#FAEEDA" },
  { bg: "#185FA5", fg: "#E6F1FB" },
  { bg: "#534AB7", fg: "#EEEDFE" },
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function initials(name?: string | null) {
  return (name || "?")
    .split(" ")
    .map((word) => word[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

function colorIndexFromId(value?: string | null) {
  const source = value || "";
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) >>> 0;
  }
  return hash % colors.length;
}

function avatarStyle(index: number) {
  const color = colors[index % colors.length];
  return { background: color.bg, color: color.fg };
}

function memberAvatarStyle(member?: Pick<Member, "userId" | "id"> | null) {
  return avatarStyle(colorIndexFromId(member?.userId || member?.id));
}

function userAvatarStyle(user?: User | null) {
  return avatarStyle(colorIndexFromId(user?.id || user?.email));
}

const navIconPaths: Record<Tab, JSX.Element> = {
  chores: (
    <>
      <path d="M18 3 10 11" />
      <path d="M10 11 4 19h9z" />
      <path d="M7 15v4M10.5 12.5V18" />
    </>
  ),
  expenses: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10" />
      <path d="M15 9.5c0-1.4-1.4-2.5-3-2.5s-3 1-3 2.3c0 3 6 1.4 6 4.4 0 1.3-1.4 2.3-3 2.3s-3-1.1-3-2.5" />
    </>
  ),
  agreement: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M9 3v2h6V3" />
      <path d="M8 10h8M8 13.5h8M8 17h5" />
    </>
  ),
  house: (
    <>
      <path d="M3 11.5 12 4l9 7.5" />
      <path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9" />
    </>
  ),
};

function NavIcon({ tab }: { tab: Tab }) {
  return (
    <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {navIconPaths[tab]}
    </svg>
  );
}

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.error || `Request failed with status ${res.status}`);
  return data;
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizedDescription(value: string) {
  return value.trim().toLowerCase();
}

function normalizedAmount(value: number) {
  return Math.round(value * 100) / 100;
}

export default function NestApp() {
  const [page, setPage] = useState<"login" | "app">("login");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loginErr, setLoginErr] = useState("");
  const [appErr, setAppErr] = useState("");
  const [expenseErr, setExpenseErr] = useState("");
  const [modalErr, setModalErr] = useState("");
  const [inviteMsg, setInviteMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [tab, setTabState] = useState<Tab>("house");
  const [houses, setHouses] = useState<House[]>([]);
  const [activeHouse, setActiveHouse] = useState<string | null>(null);
  const [chores, setChores] = useState<Record<string, Chore[]>>({});
  const [txns, setTxns] = useState<Record<string, Txn[]>>({});
  const [invites, setInvites] = useState<Invite[]>([]);
  const [houseInvites, setHouseInvites] = useState<Record<string, PendingInvite[]>>({});
  const [numWeeks, setNumWeeks] = useState<Record<string, number>>({});
  const [choreWeek, setChoreWeek] = useState(1);
  const [weekPage, setWeekPage] = useState(0);
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [modal, setModal] = useState<null | "create-house" | "add-member" | "view-members" | "view-profile" | "set-weeks" | "add-chore" | "add-txn" | "delete-chore" | "delete-chore-blocked" | "remove-member" | "leave-house-admin-block" | "delete-account" | "delete-account-admin-block" | "delete-house">(null);
  const [modalInput, setModalInput] = useState("");
  const [newChoreName, setNewChoreName] = useState("");
  const [newChoreDifficulty, setNewChoreDifficulty] = useState("");
  const [txnForm, setTxnForm] = useState({ memberId: "", desc: "", amount: "", currency: DEFAULT_CURRENCY, date: today(), direction: "you-get", err: "" });
  const [expenseMode, setExpenseMode] = useState<"single" | "group">("single");
  const [groupTxnForm, setGroupTxnForm] = useState({ desc: "", amount: "", currency: DEFAULT_CURRENCY, date: today(), memberIds: [] as string[], err: "" });
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfViewUrl, setPdfViewUrl] = useState<string | null>(null);
  const [pdfCanDelete, setPdfCanDelete] = useState(false);
  const [pdfInputKey, setPdfInputKey] = useState(0);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [choreToDelete, setChoreToDelete] = useState<Chore | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);

  // The house whose PDF is on screen, and how many times each house's PDF was
  // changed here. Used to ignore PDF details that were loaded before a change.
  const agreementHouse = useRef<string | null>(null);
  const agreementChanges = useRef<Record<string, number>>({});

  const house = houses.find((item) => item.id === activeHouse) || houses[0] || null;
  const me = house?.members.find((member) => member.userId === currentUser?.id);
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

  function setAgreementFile(file: AgreementFile) {
    setPdfName(file?.fileName || null);
    setPdfUrl(file?.dataUrl || null);
    setPdfViewUrl(file?.viewUrl || null);
    setPdfCanDelete(Boolean(file?.canDelete));
    setPdfInputKey((value) => value + 1);
  }

  function applyAgreementChange(houseId: string, file: AgreementFile) {
    agreementChanges.current[houseId] = (agreementChanges.current[houseId] || 0) + 1;
    if (agreementHouse.current === houseId) setAgreementFile(file);
  }

  function arrayBufferToBase64(buffer: ArrayBuffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
    }
    return window.btoa(binary);
  }

  function setTab(next: Tab) {
    setTabState(next);
    setSelectedMember(null);
    setExpenseErr("");
    if (next !== "house") setInviteMsg("");
  }

  async function loadHouseData(houseId: string, sourceHouses = houses) {
    agreementHouse.current = houseId;
    const changesBefore = agreementChanges.current[houseId] || 0;
    const [rawChores, rawTxns, agreement, rawInvites] = await Promise.all([
      api<any[]>(`/api/houses/${houseId}/chores`),
      api<any[]>(`/api/houses/${houseId}/transactions`),
      api<AgreementFile>(`/api/houses/${houseId}/agreement`),
      api<PendingInvite[]>(`/api/houses/${houseId}/invites`),
    ]);
    if (agreementHouse.current === houseId && (agreementChanges.current[houseId] || 0) === changesBefore) setAgreementFile(agreement);
    setHouseInvites((prev) => ({ ...prev, [houseId]: rawInvites }));
    const currentHouse = sourceHouses.find((item) => item.id === houseId) || house;
    setChores((prev) => ({
      ...prev,
      [houseId]: rawChores.map((chore) => {
        const doneByWeek: Record<number, string[]> = {};
        chore.completions?.forEach((completion: any) => {
          if (!completion.completed) return;
          const member = currentHouse?.members.find((item) => item.userId === completion.userId);
          if (member) doneByWeek[completion.weekNumber] = [...(doneByWeek[completion.weekNumber] || []), member.id];
        });
        return { id: chore.id, name: chore.name, difficulty: chore.difficulty || 1, doneByWeek };
      }),
    }));
    setTxns((prev) => ({
      ...prev,
      [houseId]: rawTxns.map((txn) => {
        const from = currentHouse?.members.find((item) => item.userId === txn.fromUser.id);
        const to = currentHouse?.members.find((item) => item.userId === txn.toUser.id);
        return {
          id: txn.id,
          from: from?.id || txn.fromUser.id,
          to: to?.id || txn.toUser.id,
          fromUserId: txn.fromUser.id,
          toUserId: txn.toUser.id,
          amount: Number(txn.amount || 0),
          currency: txn.currency || DEFAULT_CURRENCY,
          desc: txn.description || "",
          date: txn.date || today(),
          paid: Boolean(txn.paid),
          paidConfirmationRequested: Boolean(txn.paidConfirmationRequested),
        };
      }),
    }));
  }

  async function loadApp(preferredHouseId?: string) {
    setLoading(true);
    setAppErr("");
    try {
      const [houseData, inviteData] = await Promise.all([api<House[]>("/api/houses"), api<Invite[]>("/api/invites")]);
      setHouses(houseData);
      setInvites(inviteData);
      const nextActive =
        preferredHouseId && houseData.some((item) => item.id === preferredHouseId)
          ? preferredHouseId
          : activeHouse && houseData.some((item) => item.id === activeHouse)
            ? activeHouse
            : houseData[0]?.id || null;
      setActiveHouse(nextActive);
      setNumWeeks(Object.fromEntries(houseData.map((item) => [item.id, item.choreWeeks || 3])));
      if (nextActive) await loadHouseData(nextActive, houseData);
    } catch (error) {
      setAppErr(error instanceof Error ? error.message : "Could not load app");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    api<{ user: User }>("/api/auth/me")
      .then(({ user }) => {
        setCurrentUser(user);
        setPage("app");
      })
      .catch(() => setPage("login"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (page !== "login") return;
    const error = new URLSearchParams(window.location.search).get("error");
    if (error) {
      setLoginErr(error);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [page]);

  useEffect(() => {
    if (page === "app" && currentUser) void loadApp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, currentUser]);

  const visibleWeeks = useMemo(() => {
    const total = activeHouse ? numWeeks[activeHouse] || 3 : 3;
    const start = weekPage * 3 + 1;
    return Array.from({ length: Math.min(3, total - start + 1) }, (_, index) => start + index);
  }, [activeHouse, numWeeks, weekPage]);

  function assignmentsForWeek() {
    if (!house) return [];
    const activeMembers = house.members.filter((member) => member.status === "ACTIVE");
    const list = [...(chores[house.id] || [])].sort((first, second) => {
      const difficultyDiff = second.difficulty - first.difficulty;
      if (difficultyDiff !== 0) return difficultyDiff;
      return first.name.localeCompare(second.name);
    });
    if (!activeMembers.length) return [];
    return list
      .map((chore, index) => ({ chore, memberId: activeMembers[(index + choreWeek - 1) % activeMembers.length].id }))
      .sort((first, second) => {
        const firstMember = activeMembers.find((member) => member.id === first.memberId);
        const secondMember = activeMembers.find((member) => member.id === second.memberId);
        const firstIsCurrentUser = firstMember?.userId === currentUser?.id;
        const secondIsCurrentUser = secondMember?.userId === currentUser?.id;
        if (firstIsCurrentUser !== secondIsCurrentUser) return firstIsCurrentUser ? -1 : 1;
        const memberDiff = (firstMember?.name || "").localeCompare(secondMember?.name || "");
        if (memberDiff !== 0) return memberDiff;
        const colorDiff =
          colorIndexFromId(firstMember?.userId || firstMember?.id) -
          colorIndexFromId(secondMember?.userId || secondMember?.id);
        if (colorDiff !== 0) return colorDiff;
        const memberOrderDiff =
          activeMembers.findIndex((member) => member.id === first.memberId) -
          activeMembers.findIndex((member) => member.id === second.memberId);
        if (memberOrderDiff !== 0) return memberOrderDiff;
        return first.chore.name.localeCompare(second.chore.name);
      });
  }

  // Totals stay unrounded. Rounding is only used to decide whether a balance is settled.
  function netBalByCurrency(a: string, b: string) {
    const totals: Record<string, number> = {};
    for (const txn of house ? txns[house.id] || [] : []) {
      if (txn.paid) continue;
      if (txn.from === a && txn.to === b) totals[txn.currency] = (totals[txn.currency] || 0) + txn.amount;
      else if (txn.from === b && txn.to === a) totals[txn.currency] = (totals[txn.currency] || 0) - txn.amount;
    }
    return sortCurrencyCodes(Object.keys(totals).filter((currency) => normalizedAmount(totals[currency]) !== 0)).map((currency) => ({
      currency,
      amount: totals[currency],
    }));
  }

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => null);
    setCurrentUser(null);
    setPage("login");
    setHouses([]);
    setInvites([]);
    setShowLogoutConfirm(false);
    setShowUserMenu(false);
  }

  async function deleteAccount() {
    await api("/api/auth/account", { method: "DELETE" });
    setCurrentUser(null);
    setPage("login");
    setHouses([]);
    setInvites([]);
    setModal(null);
    setShowUserMenu(false);
  }

  function hasLastAdminAccountBlock() {
    if (!currentUser) return false;
    return houses.some((item) => {
      const activeMembers = item.members.filter((member) => member.status === "ACTIVE");
      const meInHouse = activeMembers.find((member) => member.userId === currentUser.id);
      if (!meInHouse || meInHouse.role !== "ADMIN" || activeMembers.length <= 1) return false;
      return activeMembers.filter((member) => member.role === "ADMIN").length === 1;
    });
  }

  function hasLastAdminLeaveBlock(member: Member) {
    if (!house || !currentUser || member.userId !== currentUser.id || member.role !== "ADMIN") return false;
    const activeMembers = house.members.filter((item) => item.status === "ACTIVE");
    if (activeMembers.length <= 1) return false;
    return activeMembers.filter((item) => item.role === "ADMIN").length === 1;
  }

  async function submitModal() {
    if (!modal) return;
    try {
      setModalErr("");
      let preferredHouseId: string | undefined;
      if (modal === "create-house" && modalInput.trim()) {
        const createdHouse = await api<House>("/api/houses", { method: "POST", body: JSON.stringify({ name: modalInput.trim() }) });
        preferredHouseId = createdHouse.id;
        setActiveHouse(createdHouse.id);
        setTabState("chores");
      }
      if (modal === "add-member" && house && modalInput.trim()) {
        if (!isValidEmail(modalInput.trim())) {
          setModalErr("Please enter a valid email address.");
          return;
        }
        const result = await api<{ message: string }>(`/api/houses/${house.id}/members`, {
          method: "POST",
          body: JSON.stringify({ email: modalInput.trim() }),
        });
        setInviteMsg(result.message);
      }
      if (modal === "set-weeks" && activeHouse) {
        const value = parseWeeks(modalInput || 3);
        await api<House>(`/api/houses/${activeHouse}`, {
          method: "PATCH",
          body: JSON.stringify({ choreWeeks: value }),
        });
        setNumWeeks((prev) => ({ ...prev, [activeHouse]: value }));
        setWeekPage(0);
        setChoreWeek(1);
      }
      setModal(null);
      setModalInput("");
      await loadApp(preferredHouseId);
    } catch (error) {
      if (modal === "add-member" || modal === "set-weeks") setModalErr(error instanceof Error ? error.message : "Action failed");
      else setAppErr(error instanceof Error ? error.message : "Action failed");
    }
  }

  async function addChore() {
    if (!house) return;
    await api(`/api/houses/${house.id}/chores`, {
      method: "POST",
      body: JSON.stringify({ name: newChoreName.trim(), difficulty: Number(newChoreDifficulty || 1) }),
    });
    setModal(null);
    setNewChoreName("");
    setNewChoreDifficulty("");
    await loadHouseData(house.id);
  }

  async function completeChore(chore: Chore, isDone: boolean) {
    if (!house) return;
    await api(`/api/chores/${chore.id}/complete`, {
      method: "POST",
      body: JSON.stringify({ weekNumber: choreWeek, completed: !isDone }),
    });
    await loadHouseData(house.id);
  }

  async function deleteChore() {
    if (!house || !choreToDelete) return;
    await api(`/api/chores/${choreToDelete.id}?weekNumber=${choreWeek}`, { method: "DELETE" });
    setModal(null);
    setChoreToDelete(null);
    await loadHouseData(house.id);
  }

  function hasDuplicateExpense(input: TxnInput) {
    if (!house) return false;
    const desc = normalizedDescription(input.description);
    const amount = normalizedAmount(input.amount);
    return (txns[house.id] || []).some((txn) =>
      !txn.paid &&
      normalizedDescription(txn.desc) === desc &&
      txn.date === input.date &&
      normalizedAmount(txn.amount) === amount &&
      txn.currency === input.currency &&
      txn.fromUserId === input.fromUserId &&
      txn.toUserId === input.toUserId
    );
  }

  async function addTxn() {
    if (!house || !me) return;
    const member = house.members.find((item) => item.id === txnForm.memberId);
    if (!member) return setTxnForm((prev) => ({ ...prev, err: "Please select a member." }));
    const amount = normalizedAmount(Number(txnForm.amount));
    const description = txnForm.desc.trim();
    if (!description) return setTxnForm((prev) => ({ ...prev, err: "Please enter a description." }));
    if (!amount || amount <= 0) return setTxnForm((prev) => ({ ...prev, err: "Please enter a valid amount." }));
    if (!txnForm.date) return setTxnForm((prev) => ({ ...prev, err: "Please select a date." }));
    const body = {
      fromUserId: txnForm.direction === "you-get" ? member.userId : me.userId,
      toUserId: txnForm.direction === "you-get" ? me.userId : member.userId,
      amount,
      currency: txnForm.currency,
      description,
      date: txnForm.date,
    };
    if (hasDuplicateExpense(body)) return setTxnForm((prev) => ({ ...prev, err: "There seems to be a duplicate expense. Please recheck." }));
    try {
      await api(`/api/houses/${house.id}/transactions`, { method: "POST", body: JSON.stringify(body) });
    } catch (error) {
      return setTxnForm((prev) => ({ ...prev, err: error instanceof Error ? error.message : "Could not add this expense." }));
    }
    setModal(null);
    setTxnForm({ memberId: "", desc: "", amount: "", currency: DEFAULT_CURRENCY, date: today(), direction: "you-get", err: "" });
    await loadHouseData(house.id);
  }

  async function addGroupTxn() {
    if (!house || !me) return;
    const selectedIds = Array.from(new Set([...groupTxnForm.memberIds, me.id]));
    const selectedMembers = house.members.filter((member) => selectedIds.includes(member.id));
    if (!selectedMembers.length) return setGroupTxnForm((prev) => ({ ...prev, err: "Please select at least one member." }));
    const amount = Number(groupTxnForm.amount);
    if (!amount || amount <= 0) return setGroupTxnForm((prev) => ({ ...prev, err: "Please enter a valid total amount." }));
    const description = groupTxnForm.desc.trim();
    if (!description) return setGroupTxnForm((prev) => ({ ...prev, err: "Please enter a description." }));
    if (!groupTxnForm.date) return setGroupTxnForm((prev) => ({ ...prev, err: "Please select a date." }));
    const share = Math.round((amount / selectedMembers.length) * 100) / 100;
    const membersToCharge = selectedMembers.filter((member) => member.id !== me.id);
    if (!membersToCharge.length) return setGroupTxnForm((prev) => ({ ...prev, err: "Please select at least one other member to charge." }));
    const generatedTxns = membersToCharge.map((member) => ({
      fromUserId: member.userId,
      toUserId: me.userId,
      amount: share,
      currency: groupTxnForm.currency,
      description,
      date: groupTxnForm.date,
    }));
    if (generatedTxns.some(hasDuplicateExpense)) {
      return setGroupTxnForm((prev) => ({ ...prev, err: "There seems to be a duplicate expense. Please recheck." }));
    }

    try {
      await Promise.all(
        generatedTxns.map((body) =>
          api(`/api/houses/${house.id}/transactions`, {
            method: "POST",
            body: JSON.stringify(body),
          }),
        ),
      );
    } catch (error) {
      return setGroupTxnForm((prev) => ({ ...prev, err: error instanceof Error ? error.message : "Could not add this expense." }));
    }
    setModal(null);
    setGroupTxnForm({ desc: "", amount: "", currency: DEFAULT_CURRENCY, date: today(), memberIds: [], err: "" });
    setExpenseMode("single");
    await loadHouseData(house.id);
  }

  async function renameHouse() {
    if (!house || !modalInput.trim()) return;
    await api(`/api/houses/${house.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: modalInput.trim() }),
    });
    setModalInput("");
    await loadApp();
  }

  async function updateMemberRole(member: Member, role: "ADMIN" | "MEMBER") {
    if (!house) return;
    await api(`/api/houses/${house.id}/members/${member.id}`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    });
    await loadApp();
  }

  async function removeMember() {
    if (!house || !memberToRemove) return;
    const result = await api<{ removed: boolean; houseDeleted: boolean }>(`/api/houses/${house.id}/members/${memberToRemove.id}`, {
      method: "DELETE",
    });
    setModal(null);
    setMemberToRemove(null);
    if (result.houseDeleted) {
      setActiveHouse(null);
      setTabState("house");
    }
    await loadApp();
  }

  async function deleteHouse() {
    if (!house) return;
    await api(`/api/houses/${house.id}`, { method: "DELETE" });
    setModal(null);
    setActiveHouse(null);
    setTabState("house");
    await loadApp();
  }

  function toggleGroupMember(memberId: string) {
    if (memberId === me?.id) {
      setGroupTxnForm((prev) => ({
        ...prev,
        err: "All group expenses must include you to prevent fake transactions.",
      }));
      return;
    }
    setGroupTxnForm((prev) => ({
      ...prev,
      err: "",
      memberIds: prev.memberIds.includes(memberId)
        ? prev.memberIds.filter((id) => id !== memberId)
        : [...prev.memberIds, memberId],
    }));
  }

  function groupSharePreview() {
    const amount = Number(groupTxnForm.amount);
    const selectedCount = new Set([...groupTxnForm.memberIds, ...(me ? [me.id] : [])]).size;
    if (!selectedCount || amount <= 0) return "Select members to preview each person's share.";
    const share = Math.round((amount / selectedCount) * 100) / 100;
    return `Each selected member's share: ${groupTxnForm.currency} ${share.toFixed(2)}`;
  }

  if (loading && !currentUser) return <div className="app-root"><div className="login-wrap"><div className="card">Loading...</div></div></div>;

  if (page === "login") {
    return (
      <div className="app-root">
        <main className="login-wrap">
          <header className="landing-header">
            <div className="landing-brand">
              <span className="landing-brand-icon" aria-hidden="true">🏠</span>
              <div className="landing-brand-text">
                <span className="landing-brand-name">Nest</span>
                <span className="landing-brand-tag">Shared living, simplified</span>
              </div>
            </div>
            {googleClientId && (
              <a
                className="google-signin-top"
                href="/api/auth/google/start"
                onClick={() => setAuthLoading(true)}
                aria-label="Sign in with Google"
              >
                <span className="google-mark" aria-hidden="true">G</span>
                {authLoading ? (
                  <span>Opening...</span>
                ) : (
                  <>
                    <span className="label-full">Sign in with Google</span>
                    <span className="label-short">Sign in</span>
                  </>
                )}
              </a>
            )}
          </header>

          {(loginErr || !googleClientId) && (
            <div className="landing-status">
              {loginErr && <div className="err" role="alert">{loginErr}</div>}
              {!googleClientId && <p className="google-config-note">Google Sign-In needs a client ID.</p>}
            </div>
          )}

          <section className="landing-callout">
            <span className="landing-callout-icon" aria-hidden="true">👥</span>
            <div>
              <div className="landing-eyebrow">Get started</div>
              <h2>Start with your house.</h2>
              <p>Create a house and invite your roommates to unlock everything Nest has to offer.</p>
            </div>
          </section>

          <section className="landing-features" aria-label="Features">
            <article className="feature-card">
              <span className="feature-icon" aria-hidden="true">🧹</span>
              <h3>Chores, on rotation.</h3>
              <p>Choose how many weeks to plan for, add your chores, and Nest builds a weekly rotation for you and your roommates.</p>
              <p className="feature-note">Best for households that rotate chores each week.</p>
            </article>
            <article className="feature-card">
              <span className="feature-icon" aria-hidden="true">💸</span>
              <h3>Expenses, settled.</h3>
              <p>No more keeping a mental tab of who paid for what. Nest tracks shared costs between roommates, whether you split with one person or the whole house.</p>
            </article>
            <article className="feature-card">
              <span className="feature-icon" aria-hidden="true">📄</span>
              <h3>Your agreement, always handy.</h3>
              <p>Upload your housing agreement so every roommate can find it whenever they need it.</p>
            </article>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="app-root">
      <div className="shell">
        <div className="topbar">
          <div className="brand">🏠 Nest</div>
          <button className="house-pill" onClick={() => setTab("house")}>{house?.name || "No house"}</button>
          <div className="topbar-right">
            <button className="avatar-menu-btn" onClick={() => setShowUserMenu((value) => !value)}><span className="av" style={userAvatarStyle(currentUser)}>{initials(currentUser?.name || currentUser?.email || "me")}</span></button>
            {showUserMenu && <div className="user-menu"><button onClick={() => { setShowUserMenu(false); setModal("view-profile"); }}>View Profile</button><button onClick={() => { setShowUserMenu(false); setShowLogoutConfirm(true); }}>Logout</button><button className="danger" onClick={() => { setShowUserMenu(false); setModal(hasLastAdminAccountBlock() ? "delete-account-admin-block" : "delete-account"); }}>Delete Account</button></div>}
          </div>
        </div>
        <div className="content">
          {appErr && <div className="card"><p className="err">{appErr}</p></div>}
          {tab === "chores" && (house ? renderChores() : renderNoHouseState())}
          {tab === "expenses" && (house ? renderExpenses() : renderNoHouseState())}
          {tab === "agreement" && (house ? renderAgreement() : renderNoHouseState())}
          {tab === "house" && renderHouse()}
        </div>
        <div className="bottom-nav">
          {(["chores", "expenses", "agreement", "house"] as Tab[]).map((item) => (
            <button key={item} className={`nav-btn ${tab === item ? "active" : ""}`} onClick={() => setTab(item)}>
              <span className="nav-icon"><NavIcon tab={item} /></span>
              <span>{item[0].toUpperCase() + item.slice(1)}</span>
            </button>
          ))}
        </div>
      </div>
      {modal && renderModal()}
      {showLogoutConfirm && (
        <div className="modal-bg-center">
          <div className="logout-modal">
            <div className="modal-title">Log out?</div>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 20 }}>You will be returned to the login screen.</p>
            <div className="modal-row"><button className="btn-outline" onClick={() => setShowLogoutConfirm(false)}>Cancel</button><button className="btn-sm-red" onClick={logout}>Log out</button></div>
          </div>
        </div>
      )}
    </div>
  );

  function renderNoHouseState() {
    return (
      <div className="card no-house-card">
        <p className="no-house-msg">You don&rsquo;t have a house yet. Create or join one from the House tab to get started.</p>
        <button className="btn-sm-green" onClick={() => setTab("house")}>Go to House tab</button>
      </div>
    );
  }

  function renderChores() {
    const totalWeeks = house ? numWeeks[house.id] || 3 : 3;
    const assignments = assignmentsForWeek();
    return (
      <>
        <div className="chore-controls">
          <button className="set-weeks-btn" onClick={() => { setModalErr(""); setModalInput(String(totalWeeks)); setModal("set-weeks"); }}><span>Set number of weeks</span></button>
          <button className="add-chore-bar" onClick={() => setModal("add-chore")}>Add a chore +</button>
        </div>
        <div className="week-nav">
          <button className="week-nav-arrow" disabled={weekPage === 0} onClick={() => { setWeekPage(weekPage - 1); setChoreWeek(Math.max(1, (weekPage - 1) * 3 + 1)); }}>◀</button>
          <div className="week-tabs">{visibleWeeks.map((week) => <button key={week} className={`tog-btn ${week === choreWeek ? "active" : ""}`} onClick={() => setChoreWeek(week)}>Week {week}</button>)}</div>
          <button className="week-nav-arrow" disabled={(weekPage + 1) * 3 >= totalWeeks} onClick={() => { setWeekPage(weekPage + 1); setChoreWeek((weekPage + 1) * 3 + 1); }}>▶</button>
        </div>
        {!assignments.length && <div className="card"><p style={{ fontSize: 13, color: "var(--text-secondary)" }}>No chores yet. Add one to get started.</p></div>}
        {assignments.map(({ chore, memberId }) => {
          const member = house?.members.find((item) => item.id === memberId);
          const done = (chore.doneByWeek[choreWeek] || []).includes(memberId);
          const mine = me?.id === memberId;
          return (
            <div className="chore-card" key={chore.id}>
              <div className="chore-header">
                <button className={`chk ${done ? "done" : ""}`} disabled={!mine} onClick={() => completeChore(chore, done)}>{done ? "✓" : ""}</button>
                <span className={`chore-name ${done ? "done" : ""}`}>{chore.name}</span>
                <button className="delete-chore-btn" aria-label={`Delete ${chore.name}`} onClick={() => { setChoreToDelete(chore); setModal(done ? "delete-chore" : "delete-chore-blocked"); }}>Delete</button>
              </div>
              <div className="chore-assignee">
                <div className="assignee-av" style={memberAvatarStyle(member)}>{initials(member?.name || "?")}</div>
                <span className="assignee-name">{member?.id === me?.id ? "You" : member?.name || "?"}</span>
                {done && <span className="assignee-done">✓ Done</span>}
              </div>
            </div>
          );
        })}
      </>
    );
  }

  function isTxnActionable(txn: Txn) {
    if (!me) return false;
    return !txn.paid && (!txn.paidConfirmationRequested || txn.to === me.id);
  }

  async function markAllAsPaid(rows: Txn[]) {
    if (!house || !me) return;
    const actionable = rows.filter(isTxnActionable);
    if (actionable.length === 0) return;
    setExpenseErr("");
    try {
      await Promise.all(actionable.map((txn) => api(`/api/transactions/${txn.id}/paid`, { method: "PATCH" })));
      await loadHouseData(house.id);
    } catch (error) {
      setExpenseErr(error instanceof Error ? error.message : "Could not mark all as paid.");
    }
  }

  function isTxnDeletable(txn: Txn) {
    return txn.paid;
  }

  async function deleteAllPaid(rows: Txn[]) {
    if (!house) return;
    const deletable = rows.filter(isTxnDeletable);
    if (deletable.length === 0) return;
    const count = deletable.length;
    if (!window.confirm(`Delete ${count} paid transaction${count === 1 ? "" : "s"} from your account? The other member will still be able to see ${count === 1 ? "it" : "them"}.`)) return;
    setExpenseErr("");
    try {
      await Promise.all(deletable.map((txn) => api(`/api/transactions/${txn.id}`, { method: "DELETE" })));
      await loadHouseData(house.id);
    } catch (error) {
      setExpenseErr(error instanceof Error ? error.message : "Could not delete all transactions.");
    }
  }

  function renderExpenses() {
    if (!house || !me) return null;
    const disclaimer = <p className="expense-disclaimer"><strong>Disclaimer:</strong> Use Expenses to keep shared costs organized and transparent. Please double-check entries with your roommates before paying or marking anything as paid. Nest helps track information but does not verify expenses, transfer money, or take responsibility for payment disputes.</p>;
    if (selectedMember) {
      const member = house.members.find((item) => item.id === selectedMember);
      if (!member) return null;
      const rows = (txns[house.id] || []).filter((txn) =>
        (txn.from === member.id && txn.to === me.id) ||
        (txn.from === me.id && txn.to === member.id)
      );
      const currencies = sortCurrencyCodes(Array.from(new Set(rows.map((txn) => txn.currency))));
      return (
        <>
          <button className="back-btn" onClick={() => setSelectedMember(null)}>← Back</button>
          <div className="card">
            <div className="card-title">{member.name}</div>
            {expenseErr && <div className="modal-err">{expenseErr}</div>}
            {rows.length === 0 && <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>No transactions yet.</p>}
            {currencies.map((currency) => {
              const currencyRows = rows.filter((txn) => txn.currency === currency);
              const hasActionable = currencyRows.some(isTxnActionable);
              const hasDeletable = currencyRows.some(isTxnDeletable);
              return (
                <div className="currency-section" key={currency}>
                  <div className="currency-section-header">
                    <span className="currency-section-title">{currencyLabel(currency)}</span>
                    <div className="currency-section-actions">
                      <button className="mark-all-paid-btn" disabled={!hasActionable} onClick={() => markAllAsPaid(currencyRows)}>Mark all as paid</button>
                      <button className="delete-all-btn" disabled={!hasDeletable} onClick={() => deleteAllPaid(currencyRows)}>Delete all</button>
                    </div>
                  </div>
                  {currencyRows.map((txn) => <TxnRow key={txn.id} txn={txn} member={member} />)}
                </div>
              );
            })}
            {disclaimer}
          </div>
        </>
      );
    }
    const others = house.members.filter((member) => member.status === "ACTIVE" && member.id !== me.id);
    return (
      <div className="card">
        <div className="exp-header"><button className="add-txn-btn" onClick={() => { setExpenseMode("single"); setTxnForm((prev) => ({ ...prev, date: today(), err: "" })); setGroupTxnForm((prev) => ({ ...prev, date: today(), memberIds: me ? [me.id] : [], err: "" })); setModal("add-txn"); }}>Add Transaction +</button></div>
        {others.length === 0 && <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>No other members yet. Add a registered user from the House tab first.</p>}
        {others.map((member, index) => {
          const balances = netBalByCurrency(me.id, member.id);
          return (
            <div className="mem-row" key={member.id} onClick={() => { setExpenseErr(""); setSelectedMember(member.id); }}>
              <div className="mem-info"><div className="av-md" style={memberAvatarStyle(member)}>{initials(member.name)}</div><div><div className="mem-name">{member.name}</div><div className="mem-sub">tap to see history</div></div></div>
              <div className="bal-chip-stack">
                {balances.length === 0 ? (
                  <span className="chip-bal chip-zero">Settled</span>
                ) : balances.map(({ currency, amount }) => (
                  <span key={currency} className={`chip-bal ${amount > 0 ? "chip-owe" : "chip-owed"}`}>
                    {amount > 0 ? `You pay ${currency} ${amount.toFixed(2)}` : `You get ${currency} ${Math.abs(amount).toFixed(2)}`}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
        {disclaimer}
      </div>
    );
  }

  function TxnRow({ txn, member }: { txn: Txn; member: Member }) {
    const currentUserIsReceiver = txn.to === me?.id;
    async function deleteTxn() {
      if (!window.confirm("Delete this paid transaction from your account? The other member will still be able to see it.")) return;
      if (!house) return;
      setExpenseErr("");
      try {
        await api(`/api/transactions/${txn.id}`, { method: "DELETE" });
        setTxns((prev) => ({
          ...prev,
          [house.id]: (prev[house.id] || []).filter((item) => item.id !== txn.id),
        }));
        await loadHouseData(house.id);
      } catch (error) {
        setExpenseErr(error instanceof Error ? error.message : "Could not delete this transaction.");
      }
    }
    return <div className="txn-row"><div><div className="txn-desc">{txn.desc}</div><div className="txn-meta">{txn.date} · {txn.from === me?.id ? `You → ${member.name}` : `${member.name} → You`}</div></div><div className="txn-actions"><span>{txn.currency} {txn.amount.toFixed(2)}</span>{txn.paid ? <><span className="paid-badge">Paid</span><button className="delete-txn-btn" onClick={deleteTxn}>Delete</button></> : txn.paidConfirmationRequested && !currentUserIsReceiver ? <span className="pending-paid-badge">Pending confirmation</span> : <button className="mark-paid-btn" onClick={async () => { await api(`/api/transactions/${txn.id}/paid`, { method: "PATCH" }); if (house) await loadHouseData(house.id); }}>{txn.paidConfirmationRequested && currentUserIsReceiver ? "Confirm paid" : "Mark paid"}</button>}</div></div>;
  }

  function renderAgreement() {
    async function handlePdfUpload(file?: File) {
      if (!house) return;
      if (!file) {
        setAgreementFile(null);
        return;
      }
      try {
        setAppErr("");
        const data = arrayBufferToBase64(await file.arrayBuffer());
        const agreement = await api<AgreementFile>(`/api/houses/${house.id}/agreement`, {
          method: "POST",
          body: JSON.stringify({ fileName: file.name, mimeType: file.type || "application/pdf", data }),
        });
        applyAgreementChange(house.id, agreement);
      } catch (error) {
        setAppErr(error instanceof Error ? error.message : "Could not upload PDF");
        setPdfInputKey((value) => value + 1);
      }
    }

    async function deletePdf() {
      if (!house) return;
      await api(`/api/houses/${house.id}/agreement`, { method: "DELETE" });
      applyAgreementChange(house.id, null);
    }

    return (
      <div className="agreement-view">
        <div className="card">
          <div className="card-title">Housing Agreement</div>
          {!pdfUrl && (
            <label className="upload-zone">
              <div className="upload-file-mark">PDF</div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>Tap to upload signed agreement (PDF)</div>
              <input key={pdfInputKey} type="file" accept=".pdf" hidden onChange={(event) => handlePdfUpload(event.target.files?.[0])} />
            </label>
          )}
          {pdfName && pdfUrl && (
            <div className="agreement-file-row">
              <div className="agreement-file-name">{pdfName}</div>
              {pdfViewUrl && <a className="open-pdf-link" href={pdfViewUrl} target="_blank" rel="noreferrer">Open in Browser</a>}
              {pdfCanDelete && <button className="delete-pdf-btn" onClick={deletePdf}>Delete PDF</button>}
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderHouse() {
    return (
      <>
        <div className="house-page-head">
          <div>
            <div className="card-title" style={{ marginBottom: 4 }}>Houses</div>
            <p className="house-page-sub">Choose a house, manage members, or create a new shared space.</p>
          </div>
          <button className="create-house-btn" onClick={() => setModal("create-house")}>Create House +</button>
        </div>
        {inviteMsg && <div className="card"><p style={{ color: "var(--green)", fontSize: 13 }}>{inviteMsg}</p></div>}
        {invites.length > 0 && <div className="house-section"><div className="sec-label">Invites</div>{invites.map((invite) => <div className="house-card invite-card" key={invite.id}><div><div className="house-nm">{invite.houseName}</div><div className="house-sub">Invited as {invite.email}</div></div><div className="invite-actions"><button className="btn-outline" onClick={() => handleInvite(invite.id, "decline")}>Decline</button><button className="btn-sm-green" onClick={() => handleInvite(invite.id, "accept")}>Accept</button></div></div>)}</div>}
        <div className="house-section">
          <div className="sec-label">Your Houses</div>
          {houses.length === 0 && <div className="card"><p style={{ fontSize: 13, color: "var(--text-secondary)" }}>No houses yet. Create one to get started.</p></div>}
          {houses.map((item) => {
            const myMembership = item.members.find((member) => member.userId === currentUser?.id);
            return <div className={`house-card house-list-card ${item.id === activeHouse ? "sel" : ""}`} key={item.id}><button className="house-select-btn" onClick={() => { setActiveHouse(item.id); void loadHouseData(item.id); }}><div className="house-avatar">{initials(item.name)}</div><div><div className="house-nm">{item.name}</div><div className="house-sub">{item.members.length} member{item.members.length === 1 ? "" : "s"}{item.id === activeHouse ? " · Active" : ""}</div></div></button><div className="house-card-actions"><button className="member-action-btn" onClick={() => { setActiveHouse(item.id); setModalInput(item.name); setModal("view-members"); }}>View Members</button>{myMembership?.role === "ADMIN" && <button className="house-delete-text-btn" onClick={() => { setActiveHouse(item.id); setModal("delete-house"); }}>Delete House</button>}</div></div>;
          })}
        </div>
      </>
    );
  }

  function renderMembersView() {
    if (!house || !me) return null;
    const admin = me.role === "ADMIN";
    const creator = currentUser?.id === house.creatorId;
    const pendingInvites = houseInvites[house.id] || [];
    const sortedMembers = [...house.members].sort((first, second) => {
      if (first.userId === currentUser?.id) return -1;
      if (second.userId === currentUser?.id) return 1;
      const rank = (member: Member) => (member.isCreator ? 0 : member.role === "ADMIN" ? 1 : 2);
      const rankDiff = rank(first) - rank(second);
      if (rankDiff !== 0) return rankDiff;
      return first.name.localeCompare(second.name);
    });
    return (
      <>
        <div className="modal-title">Members</div>
        <div className="member-house-title">{house.name}</div>
        {admin && <div className="rename-row"><input className="modal-input" value={modalInput} onChange={(event) => setModalInput(event.target.value)} /><button className="btn-sm-green" onClick={renameHouse}>Rename</button></div>}
        {admin && <button className="add-member-full-btn" onClick={() => { setModalInput(""); setModal("add-member"); }}>Add member</button>}
        <div className="member-list">
          {sortedMembers.map((member) => {
            const self = member.id === me.id;
            const canRemove = self || (admin && !member.isCreator);
            const canMakeAdmin = admin && member.role !== "ADMIN";
            const canRemoveAdmin = creator && member.role === "ADMIN" && !member.isCreator;
            return (
              <div className="member-manage-row" key={member.id}>
                <div className="member-main">
                  <div className="av-md" style={memberAvatarStyle(member)}>{initials(member.name)}</div>
                  <div className="member-text">
                    <div className="member-name-line"><span className="mem-name">{self ? "You" : member.name}</span>{member.role === "ADMIN" && <span className="admin-badge">Admin</span>}</div>
                    <div className="mem-sub">{member.email}{member.isCreator ? " · Creator" : ""}</div>
                  </div>
                </div>
                <div className="member-controls">
                  {canMakeAdmin && <button className="member-role-btn" onClick={() => updateMemberRole(member, "ADMIN")}>Make admin</button>}
                  {canRemoveAdmin && <button className="member-role-btn" onClick={() => updateMemberRole(member, "MEMBER")}>Remove admin</button>}
                  {canRemove && <button className="remove-member-text-btn" aria-label={self ? "Leave house" : `Remove ${member.name}`} onClick={() => { setMemberToRemove(member); setModal(hasLastAdminLeaveBlock(member) ? "leave-house-admin-block" : "remove-member"); }}>{self ? "Leave" : "Remove"}</button>}
                </div>
              </div>
            );
          })}
        </div>
        {pendingInvites.length > 0 && (
          <>
            <div className="sec-label" style={{ marginTop: 14 }}>Pending Invites</div>
            <div className="member-list">
              {pendingInvites.map((invite) => (
                <div className="member-manage-row" key={invite.id}>
                  <div className="member-main">
                    <div className="av-md" style={avatarStyle(colorIndexFromId(invite.email))}>{initials(invite.name || invite.email)}</div>
                    <div className="member-text">
                      <div className="member-name-line"><span className="mem-name">{invite.name || invite.email}</span><span className="invite-pending-badge">Pending</span></div>
                      {invite.name && <div className="mem-sub">{invite.email}</div>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </>
    );
  }

  function renderProfileView() {
    if (!currentUser) return null;
    return (
      <div className="profile-view">
        <div className="av-lg" style={userAvatarStyle(currentUser)}>{initials(currentUser.name || currentUser.email || "me")}</div>
        <div className="profile-name">{currentUser.name}</div>
        <div className="profile-email">{currentUser.email}</div>
      </div>
    );
  }

  async function handleInvite(id: string, action: "accept" | "decline") {
    const result = await api<{ message: string }>(`/api/invites/${id}/${action}`, { method: "POST" });
    setInviteMsg(result.message);
    await loadApp();
  }

  function renderAddTransactionModal() {
    if (!house) return null;
    return (
      <>
        <div className="modal-title">Add Transaction</div>
        <div className="expense-mode-tabs">
          <button type="button" className={`expense-mode-btn ${expenseMode === "single" ? "active" : ""}`} onClick={() => setExpenseMode("single")}>Single Expense</button>
          <button type="button" className={`expense-mode-btn ${expenseMode === "group" ? "active" : ""}`} onClick={() => { setExpenseMode("group"); setGroupTxnForm((prev) => ({ ...prev, memberIds: Array.from(new Set([...(me ? [me.id] : []), ...prev.memberIds])), err: "" })); }}>Group Expense</button>
        </div>
        {expenseMode === "single" ? (
          <>
            <div className="modal-field">
              <label>Member</label>
              <select className="modal-select" value={txnForm.memberId} onChange={(event) => setTxnForm((prev) => ({ ...prev, memberId: event.target.value, err: "" }))}>
                <option value="">Select a member...</option>
                {house.members.filter((item) => item.id !== me?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div className="modal-field"><label>Description</label><input className="modal-input" value={txnForm.desc} onChange={(event) => setTxnForm((prev) => ({ ...prev, desc: event.target.value, err: "" }))} /></div>
            <div className="modal-field"><label>Date</label><input className="modal-input" type="date" value={txnForm.date} onChange={(event) => setTxnForm((prev) => ({ ...prev, date: event.target.value, err: "" }))} /></div>
            <div className="modal-field">
              <label>Currency</label>
              <select className="modal-select" value={txnForm.currency} onChange={(event) => setTxnForm((prev) => ({ ...prev, currency: event.target.value, err: "" }))}>
                {CURRENCIES_FOR_SELECT.map((currency) => <option key={currency.code} value={currency.code}>{currency.name} ({currency.code})</option>)}
              </select>
            </div>
            <div className="modal-field"><label>Amount</label><div className="money-input-wrap"><span>{txnForm.currency}</span><input className="modal-input" type="number" value={txnForm.amount} onChange={(event) => setTxnForm((prev) => ({ ...prev, amount: event.target.value, err: "" }))} /></div></div>
            <div className="direction-toggle">
              <button type="button" className={`dir-btn ${txnForm.direction === "you-get" ? "active" : ""}`} onClick={() => setTxnForm((prev) => ({ ...prev, direction: "you-get", err: "" }))}>You get</button>
              <button type="button" className={`dir-btn ${txnForm.direction === "you-pay" ? "active" : ""}`} onClick={() => setTxnForm((prev) => ({ ...prev, direction: "you-pay", err: "" }))}>You pay</button>
            </div>
            {txnForm.err && <div className="modal-err">{txnForm.err}</div>}
          </>
        ) : (
          <>
            <div className="modal-field"><label>Description</label><input className="modal-input" value={groupTxnForm.desc} onChange={(event) => setGroupTxnForm((prev) => ({ ...prev, desc: event.target.value, err: "" }))} /></div>
            <div className="modal-field"><label>Date</label><input className="modal-input" type="date" value={groupTxnForm.date} onChange={(event) => setGroupTxnForm((prev) => ({ ...prev, date: event.target.value, err: "" }))} /></div>
            <div className="modal-field">
              <label>Currency</label>
              <select className="modal-select" value={groupTxnForm.currency} onChange={(event) => setGroupTxnForm((prev) => ({ ...prev, currency: event.target.value, err: "" }))}>
                {CURRENCIES_FOR_SELECT.map((currency) => <option key={currency.code} value={currency.code}>{currency.name} ({currency.code})</option>)}
              </select>
            </div>
            <div className="modal-field"><label>Total amount</label><div className="money-input-wrap"><span>{groupTxnForm.currency}</span><input className="modal-input" type="number" value={groupTxnForm.amount} onChange={(event) => setGroupTxnForm((prev) => ({ ...prev, amount: event.target.value, err: "" }))} /></div></div>
            <div className="modal-field">
              <label>Applies to</label>
              <div className="member-check-list">
                {house.members.filter((item) => item.status === "ACTIVE").map((item) => {
                  const isCurrentUser = item.id === me?.id;
                  return (
                    <label className={`member-check-row ${isCurrentUser ? "locked" : ""}`} key={item.id}>
                      <input type="checkbox" checked={isCurrentUser || groupTxnForm.memberIds.includes(item.id)} onChange={() => toggleGroupMember(item.id)} />
                      <span>{isCurrentUser ? `${item.name} (You)` : item.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <p className="split-preview">{groupSharePreview()}</p>
            {groupTxnForm.err && <div className="modal-err">{groupTxnForm.err}</div>}
          </>
        )}
      </>
    );
  }

  function renderModal() {
    if (!modal) return null;
    return (
      <div className="modal-bg">
        <div className="modal">
          {modal === "create-house" && <><div className="modal-title">New house</div><input className="modal-input" value={modalInput} onChange={(event) => setModalInput(event.target.value)} placeholder="e.g. Maple Street House" /></>}
          {modal === "add-member" && house && <><div className="modal-title">Add member to {house.name}</div><input className="modal-input" value={modalInput} onChange={(event) => { setModalErr(""); setModalInput(event.target.value); }} placeholder="Registered user email" /><p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "12px 0" }}>They will see this invite when they sign in with that email.</p>{modalErr && <div className="modal-err">{modalErr}</div>}</>}
          {modal === "view-members" && renderMembersView()}
          {modal === "view-profile" && renderProfileView()}
          {modal === "remove-member" && memberToRemove && <><div className="modal-title">{memberToRemove.id === me?.id ? "Leave house?" : "Remove member?"}</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>{memberToRemove.id === me?.id && house?.members.length === 1 ? "You are the last member. Leaving will permanently delete this house." : memberToRemove.id === me?.id ? "Are you sure you want to leave?" : `${memberToRemove.name} will be removed from this house.`}</p></>}
          {modal === "leave-house-admin-block" && <><div className="modal-title">Appoint another admin first</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}><strong>You are the last admin of this house. Make another member an admin first before deleting your account.</strong></p></>}
          {modal === "delete-account-admin-block" && <><div className="modal-title">Appoint another admin first</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}><strong>You are the last admin of an active house. Make another member an admin first before deleting your account.</strong></p></>}
          {modal === "delete-account" && <><div className="modal-title">Delete account?</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>This change will be permanent. You will need to sign up again if you change your mind. Are you sure you want to delete your account?</p></>}
          {modal === "delete-house" && house && <><div className="modal-title">Delete house?</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>{`"${house.name}" and all of its chores, expenses, invites, and members will be permanently deleted.`}</p></>}
          {modal === "set-weeks" && <><div className="modal-title">Set number of weeks</div><input className="modal-input" type="number" min={1} max={MAX_WEEKS} step={1} value={modalInput} onChange={(event) => { setModalErr(""); setModalInput(event.target.value); }} />{modalErr && <div className="modal-err">{modalErr}</div>}</>}
          {modal === "add-chore" && <><div className="modal-title">Add a chore</div><div className="modal-field"><label>Chore name</label><input className="modal-input" value={newChoreName} onChange={(event) => setNewChoreName(event.target.value)} /></div><div className="modal-field"><label>Difficulty (from 1 to 5)</label><div className="difficulty-slider-row"><div className="difficulty-slider-wrap"><input className="difficulty-slider" type="range" min={1} max={5} step={1} value={newChoreDifficulty || "1"} onChange={(event) => setNewChoreDifficulty(event.target.value)} /><div className="difficulty-number-line">{[1, 2, 3, 4, 5].map((value) => <span key={value}>{value}</span>)}</div></div><span className="difficulty-value">{newChoreDifficulty || "1"}</span></div></div></>}
          {modal === "delete-chore" && <><div className="modal-title">Delete chore?</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>{choreToDelete ? `"${choreToDelete.name}" will be permanently removed.` : "This chore will be permanently removed."}</p></>}
          {modal === "delete-chore-blocked" && <><div className="modal-title" style={{ color: "var(--text-danger)" }}>Can&rsquo;t delete yet</div><p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>{choreToDelete ? `"${choreToDelete.name}" can only be deleted once it has been marked complete for Week ${choreWeek}.` : `Chores can only be deleted once they have been marked complete for Week ${choreWeek}.`}</p></>}
          {modal === "add-txn" && renderAddTransactionModal()}
          {modal !== "view-members" && modal !== "view-profile" && modal !== "delete-account-admin-block" && modal !== "leave-house-admin-block" && modal !== "delete-chore-blocked" && <div className="modal-row" style={{ marginTop: 16 }}><button className="btn-outline" onClick={() => { setModal(null); setChoreToDelete(null); setMemberToRemove(null); setExpenseMode("single"); setTxnForm({ memberId: "", desc: "", amount: "", currency: DEFAULT_CURRENCY, date: today(), direction: "you-get", err: "" }); setGroupTxnForm({ desc: "", amount: "", currency: DEFAULT_CURRENCY, date: today(), memberIds: [], err: "" }); }}>Cancel</button><button className={modal === "delete-chore" || modal === "remove-member" || modal === "delete-account" || modal === "delete-house" ? "btn-sm-red" : "btn-sm-green"} onClick={modal === "add-chore" ? addChore : modal === "add-txn" ? expenseMode === "group" ? addGroupTxn : addTxn : modal === "delete-chore" ? deleteChore : modal === "remove-member" ? removeMember : modal === "delete-account" ? deleteAccount : modal === "delete-house" ? deleteHouse : submitModal}>{modal === "add-txn" ? "Add" : modal === "delete-chore" || modal === "delete-account" || modal === "delete-house" ? "Delete" : modal === "remove-member" ? memberToRemove?.id === me?.id ? "Leave" : "Remove" : "Save"}</button></div>}
          {modal === "delete-account-admin-block" && <div className="modal-row" style={{ marginTop: 16 }}><button className="btn-outline" onClick={() => setModal(null)}>Close</button></div>}
          {modal === "leave-house-admin-block" && <div className="modal-row" style={{ marginTop: 16 }}><button className="btn-outline" onClick={() => { setModal(null); setMemberToRemove(null); }}>Close</button></div>}
          {modal === "view-members" && <div className="modal-row" style={{ marginTop: 16 }}><button className="btn-outline" onClick={() => setModal(null)}>Close</button></div>}
          {modal === "view-profile" && <div className="modal-row" style={{ marginTop: 16 }}><button className="btn-outline" onClick={() => setModal(null)}>Close</button></div>}
          {modal === "delete-chore-blocked" && <div className="modal-row" style={{ marginTop: 16 }}><button className="btn-outline" onClick={() => { setModal(null); setChoreToDelete(null); }}>Close</button></div>}
        </div>
      </div>
    );
  }
}

