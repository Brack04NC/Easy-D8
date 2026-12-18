/* Profile imagery is already resized and compressed for this fixed-card demo. */

import { FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Modal } from "./components/Dialog";

import { demoProfiles } from "@/data/demo-profiles";
import { useAndroidBack } from "@/lib/native";
import { useDiscoveryProfiles } from "@/hooks/use-discovery-profiles";

type Tab = "discover" | "matches" | "messages" | "profile";
type IconName =
  | "bell"
  | "bookmark"
  | "check"
  | "chevron"
  | "close"
  | "compass"
  | "filter"
  | "heart"
  | "location"
  | "message"
  | "more"
  | "profile"
  | "search"
  | "send"
  | "shield"
  | "spark"
  | "users";

type ChatMessage = {
  id: number;
  from: "me" | "them";
  text: string;
  time: string;
};

type Filters = {
  distance: number;
  ageMin: number;
  ageMax: number;
  verifiedOnly: boolean;
  intentions: string[];
};

const initialMessages: ChatMessage[] = [
  {
    id: 1,
    from: "them",
    text: "Ciao! Direi che l’87% ci ha visto giusto 😊",
    time: "22:14",
  },
  {
    id: 2,
    from: "me",
    text: "Direi di sì. Partiamo da un drink tranquillo?",
    time: "22:16",
  },
  {
    id: 3,
    from: "them",
    text: "Volentieri. Prima ci diciamo cosa cerchiamo, senza fraintendimenti?",
    time: "22:17",
  },
];

const navItems: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: "discover", label: "Scopri", icon: "compass" },
  { id: "matches", label: "Match", icon: "heart" },
  { id: "messages", label: "Messaggi", icon: "message" },
  { id: "profile", label: "Profilo", icon: "profile" },
];

function Icon({
  name,
  size = 24,
  strokeWidth = 1.9,
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "bell":
      return (
        <svg {...common}>
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path d="M6 3h12v18l-6-4-6 4V3Z" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );
    case "chevron":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case "compass":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
        </svg>
      );
    case "filter":
      return (
        <svg {...common}>
          <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="8" cy="17" r="2" />
        </svg>
      );
    case "heart":
      return (
        <svg {...common}>
          <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
        </svg>
      );
    case "location":
      return (
        <svg {...common}>
          <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case "message":
      return (
        <svg {...common}>
          <path d="M21 15a4 4 0 0 1-4 4H8l-5 3 1.7-5A8 8 0 1 1 21 15Z" />
        </svg>
      );
    case "more":
      return (
        <svg {...common}>
          <circle cx="5" cy="12" r="1" fill="currentColor" />
          <circle cx="12" cy="12" r="1" fill="currentColor" />
          <circle cx="19" cy="12" r="1" fill="currentColor" />
        </svg>
      );
    case "profile":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
      );
    case "send":
      return (
        <svg {...common}>
          <path d="m22 2-7 20-4-9-9-4 20-7Z" />
          <path d="M22 2 11 13" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="m12 2 1.8 5.2L19 9l-5.2 1.8L12 16l-1.8-5.2L5 9l5.2-1.8L12 2Z" />
          <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
        </svg>
      );
    default:
      return null;
  }
}

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "brand brand--compact" : "brand"}>
      <span className="brand__mark" aria-hidden="true">
        <svg viewBox="0 0 48 42" fill="none">
          <path
            d="M24 38 6.3 21.4A10.7 10.7 0 0 1 21.2 6L24 8.8 26.8 6a10.7 10.7 0 0 1 14.9 15.4L24 38Z"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <path
            d="M3 22h10l3-8 5 17 5-13 3 4h16"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="brand__text">
        Easy-<strong>D8</strong>
      </span>
    </div>
  );
}

function Pill({
  children,
  active = false,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  if (!onClick) {
    return <span className={active ? "pill pill--active" : "pill"}>{children}</span>;
  }

  return (
    <button
      className={active ? "pill pill--active" : "pill"}
      type="button"
      onClick={onClick}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className={checked ? "toggle toggle--on" : "toggle"}
      onClick={onChange}
      aria-pressed={checked}
      aria-label={label}
    >
      <span />
    </button>
  );
}

function readPreference(key: string) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writePreference(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Session state still works. */ }
}

function toggleChoice(choices: string[], choice: string) {
  return choices.includes(choice) ? choices.filter(item => item !== choice) : [...choices, choice];
}

export default function DemoApp({ notice = "Demo · persone e interazioni fittizie" }: { notice?: string } = {}) {
  const [ready, setReady] = useState(false);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [selectedIntentions, setSelectedIntentions] = useState<string[]>([
    "Qualcosa di leggero",
  ]);
  const [activeTab, setActiveTab] = useState<Tab>("discover");
  const [profileIndex, setProfileIndex] = useState(0);
  const [savedProfiles, setSavedProfiles] = useState<string[]>([]);
  const [cardDirection, setCardDirection] = useState<"left" | "right" | null>(
    null,
  );
  const [filterDraft, setFilterDraft] = useState<Filters | null>(null);
  const [safetyTarget, setSafetyTarget] = useState<{ profileId?: string } | null>(null);
  const [matchedProfileId, setMatchedProfileId] = useState<string | null>(null);
  const [chatProfileId, setChatProfileId] = useState(demoProfiles[0].id);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [preferredDistance, setPreferredDistance] = useState(20);
  const [toast, setToast] = useState("");
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({});
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [profileVisible, setProfileVisible] = useState(true);
  const [approximateLocation, setApproximateLocation] = useState(true);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onboardingTitle = useRef<HTMLHeadingElement>(null);
  const messagesViewport = useRef<HTMLDivElement>(null);
  const appShell = useRef<HTMLElement>(null);
  const focusDiscovery = useRef(false);

  const { profiles: loadedProfiles, source, sourceMessage } = useDiscoveryProfiles(ready && ageConfirmed && onboarded);
  const [blockedProfiles, setBlockedProfiles] = useState<string[]>([]);
  const [appliedFilters, setAppliedFilters] = useState<Filters>({
    distance: 80, ageMin: 18, ageMax: 70, verifiedOnly: true, intentions: [],
  });
  const discoveryProfiles = useMemo(() => loadedProfiles.filter(person => {
    const km = Number.parseFloat(person.distance);
    return !blockedProfiles.includes(person.id)
      && person.age >= appliedFilters.ageMin && person.age <= appliedFilters.ageMax
      && (Number.isNaN(km) || km <= appliedFilters.distance)
      && (!appliedFilters.verifiedOnly || person.verified)
      && (!appliedFilters.intentions.length || person.intentions.some(i => appliedFilters.intentions.includes(i)));
  }), [loadedProfiles, appliedFilters, blockedProfiles]);
  const profile = discoveryProfiles.length ? discoveryProfiles[profileIndex % discoveryProfiles.length] : null;
  const matchProfiles = demoProfiles.filter(person => !blockedProfiles.includes(person.id));
  const chatProfile = matchProfiles.find(person => person.id === chatProfileId);
  const matchedProfile = matchProfiles.find(person => person.id === matchedProfileId);
  const demoInteractions = activeTab !== "discover" || source === "demo";
  useAndroidBack(() => {
    if (filterDraft) { setFilterDraft(null); return true; }
    if (safetyTarget) { setSafetyTarget(null); return true; }
    if (matchedProfile) { setMatchedProfileId(null); return true; }
    if (notificationsOpen) { setNotificationsOpen(false); return true; }
    if (ageConfirmed && !onboarded && onboardingStep > 0) { setOnboardingStep(s => s - 1); return true; }
    if (activeTab !== "discover") { setActiveTab("discover"); return true; }
    return false;
  });
  const isSaved = profile ? savedProfiles.includes(profile.id) : false;
  const messages = threads[chatProfileId] ?? initialMessages;
  const messageDraft = messageDrafts[chatProfileId] ?? "";

  useLayoutEffect(() => {
    onboardingTitle.current?.focus({ preventScroll: true });
  }, [ageConfirmed, onboardingStep]);

  useLayoutEffect(() => {
    if (!onboarded || !focusDiscovery.current) return;
    focusDiscovery.current = false;
    appShell.current?.querySelector<HTMLButtonElement>(".bottom-nav [aria-current]")?.focus({ preventScroll: true });
  }, [onboarded]);

  useLayoutEffect(() => {
    const viewport = messagesViewport.current;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [activeTab, chatProfileId, messages]);

  useEffect(() => {
    const hydrationTimer = window.setTimeout(() => {
      const previewMode = new URLSearchParams(window.location.search).get(
        "preview",
      );
      const isLocalPreview = ["localhost", "terminal.local"].includes(
        window.location.hostname,
      );

      setAgeConfirmed(
        import.meta.env.DEV && isLocalPreview && previewMode
          ? previewMode === "app" || previewMode === "onboarding"
          : readPreference("easy-d8-age-confirmed") === "true",
      );
      setOnboarded(
        import.meta.env.DEV && isLocalPreview && previewMode
          ? previewMode === "app"
          : readPreference("easy-d8-onboarded") === "true",
      );
      setReady(true);
    }, 0);

    return () => window.clearTimeout(hydrationTimer);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
      }
    };
  }, []);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  };

  const advanceProfile = (direction: "left" | "right") => {
    if (cardDirection || !discoveryProfiles.length) {
      return;
    }
    setCardDirection(direction);
    window.setTimeout(() => {
      setProfileIndex((current) => (current + 1) % discoveryProfiles.length);
      setCardDirection(null);
    }, 260);
  };

  const handlePass = () => {
    showToast("Profilo passato");
    advanceProfile("left");
  };

  const handleSave = () => {
    if (!profile) return;
    setSavedProfiles((current) =>
      current.includes(profile.id)
        ? current.filter((id) => id !== profile.id)
        : [...current, profile.id],
    );
    showToast(isSaved ? "Rimosso dai salvati" : "Profilo salvato");
  };

  const handleInterest = () => {
    if (!profile || cardDirection) return;
    if (!demoInteractions) { showToast("L’invio di interessi non è ancora attivo per i profili Firebase."); return; }
    setCardDirection("right");
    window.setTimeout(() => {
      setCardDirection(null);
      setMatchedProfileId(profile.id);
    }, 260);
  };

  const toggleIntention = (intention: string) => {
    setSelectedIntentions(current => toggleChoice(current, intention));
  };

  const openFilters = () => setFilterDraft(appliedFilters);

  const openChat = (profileId: string) => {
    setChatProfileId(profileId);
    setActiveTab("messages");
  };

  const finishOnboarding = () => {
    writePreference("easy-d8-onboarded", "true");
    focusDiscovery.current = true;
    setAppliedFilters(current => ({ ...current, distance: preferredDistance }));
    setOnboarded(true);
    showToast("Profilo demo configurato");
  };

  const sendMessage = (event: FormEvent) => {
    event.preventDefault();
    const text = messageDraft.trim();
    if (!text || !chatProfile) return;
    setThreads((current) => ({ ...current, [chatProfile.id]: [
      ...(current[chatProfile.id] ?? initialMessages),
      {
        id: Date.now(),
        from: "me",
        text,
        time: new Date().toLocaleTimeString("it-IT", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
    ] }));
    setMessageDrafts(current => ({ ...current, [chatProfile.id]: "" }));
  };

  const screenTitle = useMemo(() => {
    if (activeTab === "matches") return "I tuoi match";
    if (activeTab === "messages") return "Messaggi";
    if (activeTab === "profile") return "Il tuo profilo";
    return "";
  }, [activeTab]);

  return <div className="demo-mode">
    <header className="demo-mode-note">{notice}</header>
    <main className="site">
      <h1 className="demo-mobile-title sr-only">Easy-D8 demo</h1>
      <div className="ambient ambient--one" />
      <div className="ambient ambient--two" />

      <section className="desktop-note" aria-label="Presentazione Easy-D8">
        <Logo />
        <div>
          <span className="eyebrow">MVP INTERATTIVO</span>
          <h1>Incontri chiari.<br />Consenso reale.</h1>
          <p>
            Un prototipo mobile-first che mette intenzioni, compatibilità e
            sicurezza prima di tutto.
          </p>
        </div>
        <div className="desktop-note__safety">
          <Icon name="shield" size={24} />
          <span>Solo maggiorenni · Profili demo · Interazioni simulate</span>
        </div>
      </section>

      <section
        ref={appShell}
        className="app-shell"
        aria-label="Prototipo Easy-D8"
        aria-hidden={!ready || !ageConfirmed || !onboarded}
        inert={!ready || !ageConfirmed || !onboarded}
        data-profile-source={source}
      >
        <header className="app-header">
          {activeTab === "discover" ? (
            <Logo compact />
          ) : (
            <div>
              <span className="screen-kicker">EASY-D8</span>
              <h2>{screenTitle}</h2>
            </div>
          )}

          <div className="header-actions">
            {activeTab === "discover" && (
              <>
                <button
                  type="button"
                  className="icon-button notification-button"
                  aria-label="Apri notifiche"
                  onClick={() => setNotificationsOpen(true)}
                >
                  <Icon name="bell" />
                  <span className="notification-dot" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Apri filtri"
                  onClick={openFilters}
                >
                  <Icon name="filter" />
                </button>
              </>
            )}
            {activeTab !== "discover" && (
              <button
                type="button"
                className="icon-button"
                aria-label="Cerca"
                onClick={() => showToast("Ricerca disponibile nel prossimo rilascio")}
              >
                <Icon name="search" />
              </button>
            )}
          </div>
        </header>

        <div className="screen-scroll">
          {activeTab === "discover" && (
            <section className="discover-view" aria-label="Scopri persone">
              <p className="source-banner" role="status">{source === "demo" ? "Demo · persone e interazioni fittizie" : sourceMessage}</p>
              {!profile ? (
                <div className="empty-state">
                  <Icon name="compass" size={36} />
                  <h3>{source === "connecting" ? "Caricamento profili…" : "Nessun profilo da mostrare"}</h3>
                  <p>{source === "firebase-error" ? "La lettura dei profili non è disponibile. Riprova tra poco." : "Puoi modificare i filtri. Se hai collegato Firebase, controlla anche che esistano profili validi e visibili."}</p>
                  <button className="outline-button" onClick={() => source === "firebase-error" ? window.location.reload() : openFilters()}>{source === "firebase-error" ? "Riprova" : "Modifica filtri"}</button>
                </div>
              ) : <>
              <article
                className={
                  cardDirection
                    ? "profile-card profile-card--" + cardDirection
                    : "profile-card"
                }
              >
                <img src={profile.image} alt={"Ritratto di " + profile.name} />
                <div className="profile-card__shade" />

                <div className="profile-badges">
                  {profile.online && (
                    <span className="status-badge">
                      <i />
                      Online ora
                    </span>
                  )}
                  {profile.verified && (
                    <span className="status-badge">
                      <span className="verified-mark">
                        <Icon name="check" size={13} strokeWidth={2.5} />
                      </span>
                      Verificata
                    </span>
                  )}
                </div>

                <span className="affinity-badge">
                  <Icon name="heart" size={18} />
                  {profile.affinity}% affinità
                </span>

                <button
                  type="button"
                  className="profile-more"
                  aria-label={"Azioni per " + profile.name}
                  onClick={() => setSafetyTarget({ profileId: profile.id })}
                >
                  <Icon name="more" />
                </button>

                <div className="profile-card__content">
                  <div className="profile-card__name-row">
                    <h2>
                      {profile.name}, {profile.age}
                    </h2>
                    <span>
                      <Icon name="location" size={18} />
                      {profile.distance}
                    </span>
                  </div>
                  <p className="profile-card__bio">{profile.bio}</p>
                  <div className="intentions" role="group" aria-label="Intenzioni">
                    {profile.intentions.map((intention) => (
                      <span key={intention}>{intention}</span>
                    ))}
                  </div>
                </div>
              </article>

              <button
                type="button"
                className="info-row affinity-row"
                onClick={() => setActiveTab("matches")}
              >
                <span className="avatar-stack" aria-hidden="true">
                  {discoveryProfiles.slice(0, 3).map((person) => (
                    <img key={person.id} src={person.image} alt="" />
                  ))}
                  {discoveryProfiles.length > 3 && <span>+{discoveryProfiles.length - 3}</span>}
                </span>
                <strong>{discoveryProfiles.length} persone affini vicino a te</strong>
                <Icon name="chevron" />
              </button>

              <button
                type="button"
                className="info-row consent-row"
                onClick={() => setSafetyTarget({ profileId: profile.id })}
              >
                <span className="gradient-icon">
                  <Icon name="shield" size={25} />
                </span>
                <span>
                  <strong>Consenso prima di tutto</strong>
                  <small>Leggi i principi Easy-D8</small>
                </span>
                <Icon name="chevron" />
              </button>

              <div className="secondary-actions">
                <button type="button" onClick={handlePass}>
                  <Icon name="close" />
                  Passa
                </button>
                <button
                  type="button"
                  className={isSaved ? "is-saved" : ""}
                  onClick={handleSave}
                >
                  <Icon name="bookmark" />
                  {isSaved ? "Salvato" : "Salva"}
                </button>
              </div>

              <button type="button" className="primary-cta" onClick={handleInterest}>
                <Icon name="heart" size={24} />
                Mi interessa
              </button>
              </>}
            </section>
          )}

          {activeTab === "matches" && (
            <section className="list-view" aria-label="Match">
              <p className="source-banner">Match demo · nessun interesse reciproco reale</p>
              <div className="section-heading">
                <div>
                  <span className="eyebrow">NUOVI</span>
                  <h3>Persone compatibili</h3>
                </div>
                <span className="counter">{matchProfiles.length}</span>
              </div>

              <div className="match-grid">
                {matchProfiles.map((person) => (
                  <button
                    type="button"
                    className="match-card"
                    key={person.id}
                    onClick={() => openChat(person.id)}
                  >
                    <img src={person.image} alt="" />
                    <span className="match-card__gradient" />
                    <span className="match-card__info">
                      <strong>{person.name}</strong>
                      <small>{person.affinity}% affinità</small>
                    </span>
                    {person.online && <i className="online-dot" />}
                  </button>
                ))}
              </div>

              <div className="section-heading section-heading--compact">
                <div>
                  <span className="eyebrow">CONVERSAZIONI</span>
                  <h3>Inizia senza pressioni</h3>
                </div>
              </div>

              {matchProfiles.slice(0, 2).map((person) => (
                <button key={person.id} type="button" className="conversation-card" onClick={() => openChat(person.id)}>
                  <img src={person.image} alt="" />
                  <span><strong>{person.name}</strong><small>Apri la conversazione dimostrativa</small></span>
                  <Icon name="chevron" />
                </button>
              ))}
            </section>
          )}

          {activeTab === "messages" && (
            <section className="chat-view demo-chat-view" aria-label={chatProfile ? "Chat con " + chatProfile.name : "Messaggi"}>
              <p className="source-banner">Chat demo · i messaggi restano in questa sessione e non vengono inviati</p>
              {!chatProfile ? <div className="empty-state"><h3>Nessuna conversazione disponibile</h3><p>Vai a Match per scegliere una conversazione demo.</p></div> : <>
              <div className="chat-person">
                <img src={chatProfile.image} alt="" />
                <span>
                  <strong>{chatProfile.name}</strong>
                  <small>
                    <i />
                    {chatProfile.online ? "Online ora" : "Attiva oggi"}
                  </small>
                </span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Opzioni chat"
                  onClick={() => setSafetyTarget({ profileId: chatProfile.id })}
                >
                  <Icon name="more" />
                </button>
              </div>

              <div className="consent-banner">
                <Icon name="shield" size={19} />
                Un match non è consenso. Chiedi, ascolta, rispetta.
              </div>

              <div className="chat-messages" ref={messagesViewport} role="log" aria-label="Messaggi della chat" tabIndex={0}>
                <span className="day-separator">OGGI</span>
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={
                      message.from === "me"
                        ? "message-bubble message-bubble--me"
                        : "message-bubble"
                    }
                  >
                    <p>{message.text}</p>
                    <time>{message.time}</time>
                  </div>
                ))}
              </div>

              <form className="message-form" onSubmit={sendMessage}>
                <label className="sr-only" htmlFor="message-input">
                  Scrivi un messaggio
                </label>
                <input
                  id="message-input"
                  value={messageDraft}
                  onChange={(event) => {
                    const value = event.target.value;
                    setMessageDrafts(current => ({ ...current, [chatProfile.id]: value }));
                  }}
                  placeholder="Scrivi un messaggio rispettoso…"
                  autoComplete="off"
                />
                <button type="submit" aria-label="Invia messaggio">
                  <Icon name="send" size={20} />
                </button>
              </form>
              </>}
            </section>
          )}

          {activeTab === "profile" && (
            <section className="profile-view" aria-label="Il tuo profilo">
              <div className="my-profile-card">
                <div className="my-avatar">
                  ED
                  <span>
                    <Icon name="check" size={12} strokeWidth={2.6} />
                  </span>
                </div>
                <div>
                  <h3>Il tuo profilo demo</h3>
                  <p>Anteprima · nessun account registrato</p>
                </div>
                <button
                  type="button"
                  onClick={() => showToast("Editor profilo in preparazione")}
                >
                  Modifica
                </button>
              </div>

              <div className="completion-card">
                <div>
                  <span className="gradient-icon">
                    <Icon name="spark" />
                  </span>
                  <span>
                    <strong>Più chiarezza, match migliori</strong>
                    <small>Aggiungi due dettagli per arrivare al 100%</small>
                  </span>
                </div>
                <span className="progress-track">
                  <i />
                </span>
              </div>

              <div className="settings-group">
                <span className="settings-group__title">INTENZIONI</span>
                <div className="profile-chips">
                  {[
                    "Qualcosa di leggero",
                    "Conoscersi dal vivo",
                    "Solo se c’è intesa",
                  ].map((item) => (
                    <Pill
                      key={item}
                      active={selectedIntentions.includes(item)}
                      onClick={() => toggleIntention(item)}
                    >
                      {item}
                    </Pill>
                  ))}
                </div>
              </div>

              <div className="settings-group">
                <span className="settings-group__title">PRIVACY E SICUREZZA</span>
                <div className="setting-row">
                  <span>
                    <strong>Profilo visibile</strong>
                    <small>Compari nella sezione Scopri</small>
                  </span>
                  <Toggle
                    checked={profileVisible}
                    onChange={() => setProfileVisible((value) => !value)}
                    label="Cambia visibilità profilo"
                  />
                </div>
                <div className="setting-row">
                  <span>
                    <strong>Solo profili verificati</strong>
                    <small>Riduce account falsi e comportamenti scorretti</small>
                  </span>
                  <Toggle
                    checked={appliedFilters.verifiedOnly}
                    onChange={() => setAppliedFilters(current => ({ ...current, verifiedOnly: !current.verifiedOnly }))}
                    label="Cambia filtro profili verificati"
                  />
                </div>
                <div className="setting-row">
                  <span>
                    <strong>Posizione approssimativa</strong>
                    <small>La distanza esatta non viene mai mostrata</small>
                  </span>
                  <Toggle
                    checked={approximateLocation}
                    onChange={() => setApproximateLocation((value) => !value)}
                    label="Cambia impostazione posizione"
                  />
                </div>
              </div>

              <button
                type="button"
                className="safety-center-button"
                onClick={() => setSafetyTarget({})}
              >
                <Icon name="shield" />
                <span>
                  <strong>Centro sicurezza Easy-D8</strong>
                  <small>Consenso, blocco, segnalazioni e supporto</small>
                </span>
                <Icon name="chevron" />
              </button>

              <p className="prototype-note">
                {sourceMessage} Match, messaggi, visibilità, posizione e segnalazioni sono dimostrativi. Le modifiche non vengono salvate sul server.
              </p>
            </section>
          )}
        </div>

        <nav className="bottom-nav" aria-label="Navigazione principale">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.id}
              className={activeTab === item.id ? "is-active" : ""}
              onClick={() => setActiveTab(item.id)}
              aria-current={activeTab === item.id ? "page" : undefined}
            >
              <span>
                <Icon name={item.icon} />
                {item.id === "messages" && <i className="nav-dot" />}
              </span>
              {item.label}
            </button>
          ))}
        </nav>
      </section>

      {ready && !ageConfirmed && (
        <Modal className="modal-backdrop age-gate" labelledBy="age-title">
          <section className="age-card">
            <Logo />
            <span className="age-badge">18+</span>
            <h1 id="age-title" tabIndex={-1} data-dialog-focus>Uno spazio adulto, chiaro e rispettoso.</h1>
            <p>
              Easy-D8 è riservata esclusivamente a persone maggiorenni. Il
              consenso può essere ritirato in qualsiasi momento.
            </p>
            <ul>
              <li>
                <Icon name="check" size={18} />
                Nessuna tolleranza per molestie o pressioni
              </li>
              <li>
                <Icon name="check" size={18} />
                Nessuna prestazione o relazione in cambio di denaro
              </li>
              <li>
                <Icon name="check" size={18} />
                Blocco e segnalazione simulati in questa demo
              </li>
            </ul>
            <button
              type="button"
              className="primary-cta"
              onClick={() => {
                writePreference("easy-d8-age-confirmed", "true");
                setAgeConfirmed(true);
              }}
            >
              Confermo di avere almeno 18 anni
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => window.location.assign("about:blank")}
            >
              Esci
            </button>
            <small>Continuando accetti le regole della demo Easy-D8.</small>
          </section>
        </Modal>
      )}

      {ready && ageConfirmed && !onboarded && (
        <Modal
          className="modal-backdrop onboarding"
          labelledBy="onboarding-title"
          onClose={() => {
            if (onboardingStep > 0) setOnboardingStep(step => step - 1);
          }}
        >
          <section className="onboarding-card">
            <div className="onboarding-progress" aria-hidden="true">
              {[0, 1, 2].map((step) => (
                <i key={step} className={step <= onboardingStep ? "is-active" : ""} />
              ))}
            </div>

            {onboardingStep === 0 && (
              <>
                <span className="gradient-icon gradient-icon--large">
                  <Icon name="spark" size={30} />
                </span>
                <span className="eyebrow">PASSO 1 DI 3</span>
                <h1 id="onboarding-title" tabIndex={-1} ref={onboardingTitle} data-dialog-focus>Cosa vuoi trovare?</h1>
                <p>
                  Scegli liberamente. Potrai cambiare le intenzioni in qualsiasi
                  momento.
                </p>
                <div className="onboarding-options">
                  {[
                    "Qualcosa di leggero",
                    "Conoscersi dal vivo",
                    "Solo se c’è intesa",
                    "Vediamo come va",
                  ].map((item) => (
                    <button
                      type="button"
                      key={item}
                      className={
                        selectedIntentions.includes(item) ? "is-selected" : ""
                      }
                      onClick={() => toggleIntention(item)}
                      aria-pressed={selectedIntentions.includes(item)}
                    >
                      <span>{item}</span>
                      <Icon
                        name={selectedIntentions.includes(item) ? "check" : "chevron"}
                        size={20}
                      />
                    </button>
                  ))}
                </div>
              </>
            )}

            {onboardingStep === 1 && (
              <>
                <span className="gradient-icon gradient-icon--large">
                  <Icon name="location" size={29} />
                </span>
                <span className="eyebrow">PASSO 2 DI 3</span>
                <h1 id="onboarding-title" tabIndex={-1} ref={onboardingTitle} data-dialog-focus>Quanto vicino?</h1>
                <p>
                  Mostreremo sempre una distanza approssimativa, mai la posizione
                  esatta.
                </p>
                <div className="range-card">
                  <span>
                    <strong>Distanza massima</strong>
                    <b>{preferredDistance} km</b>
                  </span>
                  <input
                    type="range"
                    min="2"
                    max="80"
                    value={preferredDistance}
                    onChange={(event) => setPreferredDistance(Number(event.target.value))}
                    aria-label="Distanza massima"
                  />
                </div>
                <div className="privacy-preview">
                  <Icon name="shield" />
                  <span>
                    <strong>La tua zona resta privata</strong>
                    <small>Gli altri utenti vedranno solo una distanza indicativa.</small>
                  </span>
                </div>
              </>
            )}

            {onboardingStep === 2 && (
              <>
                <span className="gradient-icon gradient-icon--large">
                  <Icon name="shield" size={30} />
                </span>
                <span className="eyebrow">PASSO 3 DI 3</span>
                <h1 id="onboarding-title" tabIndex={-1} ref={onboardingTitle} data-dialog-focus>Prima viene il consenso.</h1>
                <p>
                  Un like, un match o un appuntamento non equivalgono mai al
                  consenso.
                </p>
                <div className="agreement-card">
                  <Icon name="check" />
                  <span>
                    <strong>Chiederò sempre con chiarezza</strong>
                    <small>Un sì deve essere libero, informato e reversibile.</small>
                  </span>
                </div>
                <div className="agreement-card">
                  <Icon name="check" />
                  <span>
                    <strong>Rispetterò subito un no</strong>
                    <small>Niente insistenza, pressioni o manipolazioni.</small>
                  </span>
                </div>
                <div className="agreement-card">
                  <Icon name="check" />
                  <span>
                    <strong>Userò blocco e segnalazione</strong>
                    <small>Per proteggere me e la community.</small>
                  </span>
                </div>
              </>
            )}

            <div className="onboarding-actions">
              {onboardingStep > 0 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setOnboardingStep((step) => step - 1)}
                >
                  Indietro
                </button>
              )}
              <button
                type="button"
                className="primary-cta"
                disabled={
                  onboardingStep === 0 && selectedIntentions.length === 0
                }
                onClick={() =>
                  onboardingStep < 2
                    ? setOnboardingStep((step) => step + 1)
                    : finishOnboarding()
                }
              >
                {onboardingStep === 2 ? "Entra in Easy-D8" : "Continua"}
              </button>
            </div>
          </section>
        </Modal>
      )}

      {filterDraft && (
        <Modal className="modal-backdrop modal-backdrop--sheet" labelledBy="filters-title" onClose={() => setFilterDraft(null)}>
          <section className="sheet">
            <div className="sheet__handle" />
            <header>
              <div>
                <span className="eyebrow">SCOPRI</span>
                <h2 id="filters-title">I tuoi filtri</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setFilterDraft(null)}
                aria-label="Chiudi filtri"
              >
                <Icon name="close" />
              </button>
            </header>

            <div className="range-card">
              <span>
                <strong>Distanza massima</strong>
                <b>{filterDraft.distance} km</b>
              </span>
              <input
                type="range"
                min="2"
                max="80"
                value={filterDraft.distance}
                onChange={(event) => setFilterDraft({ ...filterDraft, distance: Number(event.target.value) })}
                aria-label="Distanza massima"
              />
            </div>

            <div className="double-range">
              <span>
                <strong>Fascia d’età</strong>
                <b>
                  {filterDraft.ageMin}–{filterDraft.ageMax}
                </b>
              </span>
              <label>
                Da {filterDraft.ageMin}
                <input
                  type="range"
                  min="18"
                  max="60"
                  value={filterDraft.ageMin}
                  aria-label={`Età minima, da ${filterDraft.ageMin}`}
                  onChange={(event) => setFilterDraft({
                    ...filterDraft, ageMin: Math.min(Number(event.target.value), filterDraft.ageMax - 1),
                  })}
                />
              </label>
              <label>
                Fino a {filterDraft.ageMax}
                <input
                  type="range"
                  min="19"
                  max="70"
                  value={filterDraft.ageMax}
                  aria-label={`Età massima, fino a ${filterDraft.ageMax}`}
                  onChange={(event) => setFilterDraft({
                    ...filterDraft, ageMax: Math.max(Number(event.target.value), filterDraft.ageMin + 1),
                  })}
                />
              </label>
            </div>

            <div className="settings-group">
              <span className="settings-group__title">INTENZIONI COMPATIBILI</span>
              <div className="profile-chips">
                {[
                  "Qualcosa di leggero",
                  "Conoscersi dal vivo",
                  "Solo se c’è intesa",
                  "Stasera",
                ].map((item) => (
                  <Pill
                    key={item}
                    active={filterDraft.intentions.includes(item)}
                    onClick={() => setFilterDraft({ ...filterDraft, intentions: toggleChoice(filterDraft.intentions, item) })}
                  >
                    {item}
                  </Pill>
                ))}
              </div>
            </div>

            <div className="setting-row setting-row--standalone">
              <span>
                <strong>Solo profili verificati</strong>
                <small>Consigliato per la tua sicurezza</small>
              </span>
              <Toggle
                checked={filterDraft.verifiedOnly}
                onChange={() => setFilterDraft({ ...filterDraft, verifiedOnly: !filterDraft.verifiedOnly })}
                label="Cambia filtro profili verificati"
              />
            </div>

            <button
              type="button"
              className="primary-cta"
              onClick={() => {
                setAppliedFilters(filterDraft);
                setFilterDraft(null);
                setProfileIndex(0);
                showToast("Filtri applicati ai profili caricati");
              }}
            >
              Mostra persone compatibili
            </button>
          </section>
        </Modal>
      )}

      {safetyTarget && (
        <Modal className="modal-backdrop" labelledBy="safety-title" onClose={() => setSafetyTarget(null)}>
          <section className="dialog-card safety-dialog">
            <button
              type="button"
              className="dialog-close"
              aria-label="Chiudi"
              onClick={() => setSafetyTarget(null)}
            >
              <Icon name="close" />
            </button>
            <span className="gradient-icon gradient-icon--large">
              <Icon name="shield" size={30} />
            </span>
            <span className="eyebrow">CENTRO SICUREZZA</span>
            <h2 id="safety-title">Consenso prima di tutto</h2>
            <p>
              Ogni incontro deve essere libero, esplicito e rispettoso. Puoi
              cambiare idea in qualsiasi momento.
            </p>
            <div className="safety-points">
              <span>
                <Icon name="check" />
                Un match non implica consenso
              </span>
              <span>
                <Icon name="check" />
                Condividi il minimo indispensabile
              </span>
              <span>
                <Icon name="check" />
                Primo incontro sempre in luogo pubblico
              </span>
            </div>
            {safetyTarget.profileId && <button
              type="button"
              className="outline-button"
              onClick={() => {
                const profileId = safetyTarget.profileId;
                if (!profileId) return;
                setSafetyTarget(null);
                setBlockedProfiles(current => [...current, profileId]);
                if (chatProfileId === profileId) {
                  setChatProfileId(matchProfiles.find(person => person.id !== profileId)?.id ?? "");
                }
                setActiveTab("discover");
                setProfileIndex(0);
                showToast("Profilo nascosto in questa sessione: nessun blocco sul server.");
              }}
            >
              Blocca questo profilo
            </button>}
            <button
              type="button"
              className="danger-text"
              onClick={() => {
                setSafetyTarget(null);
                showToast("Segnalazione simulata: non è stata inviata a un moderatore.");
              }}
            >
              Segnala un comportamento
            </button>
          </section>
        </Modal>
      )}

      {matchedProfile && (
        <Modal className="modal-backdrop" labelledBy="match-title" onClose={() => setMatchedProfileId(null)}>
          <section className="dialog-card match-dialog">
            <div className="match-glow" />
            <div className="matched-avatars">
              <span className="my-avatar">ED</span>
              <img src={matchedProfile.image} alt="" />
              <span className="match-heart">
                <Icon name="heart" size={24} />
              </span>
            </div>
            <span className="eyebrow">MATCH DIMOSTRATIVO</span>
            <h2 id="match-title">Match demo con {matchedProfile.name}!</h2>
            <p>
              Questa è una simulazione. Nessun interesse è stato inviato a una persona reale.
            </p>
            <button
              type="button"
              className="primary-cta"
              onClick={() => {
                setMatchedProfileId(null);
                openChat(matchedProfile.id);
              }}
            >
              <Icon name="message" />
              Scrivi un messaggio
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setMatchedProfileId(null);
                advanceProfile("right");
              }}
            >
              Continua a scoprire
            </button>
          </section>
        </Modal>
      )}

      {notificationsOpen && (
        <Modal className="modal-backdrop modal-backdrop--sheet" labelledBy="notifications-title" onClose={() => setNotificationsOpen(false)}>
          <section className="sheet sheet--small">
            <div className="sheet__handle" />
            <header>
              <div>
                <span className="eyebrow">AGGIORNAMENTI</span>
                <h2 id="notifications-title">Notifiche</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setNotificationsOpen(false)}
                aria-label="Chiudi notifiche"
              >
                <Icon name="close" />
              </button>
            </header>
            <div className="notification-item">
              <span className="gradient-icon">
                <Icon name="heart" />
              </span>
              <span>
                <strong>Nuova persona compatibile</strong>
                <small>Giulia condivide 3 intenzioni con te · 2 min fa</small>
              </span>
            </div>
            <div className="notification-item">
              <span className="gradient-icon">
                <Icon name="shield" />
              </span>
              <span>
                <strong>Promemoria sicurezza</strong>
                <small>Condividi sempre i tuoi limiti prima di incontrarvi.</small>
              </span>
            </div>
          </section>
        </Modal>
      )}

      {toast && (
        <div className="toast" role="status">
          <Icon name="check" size={18} />
          {toast}
        </div>
      )}
    </main>
  </div>;
}
