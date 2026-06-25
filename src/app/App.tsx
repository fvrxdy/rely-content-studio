import { useState, useEffect, useCallback, useMemo } from "react";
import {
  LayoutDashboard, Plus, Calendar, Settings, Image, Clock,
  ChevronLeft, ChevronRight, X, CheckCircle, AlertCircle, Clock3,
  FileText, Edit2, Trash2, Send, Bell, Search, Upload, Zap, Menu,
  Film, Hash, Instagram, Layers, MessageSquare, ExternalLink,
  RefreshCw, WifiOff, Key, Link2, LogIn, Eye, EyeOff, Copy,
} from "lucide-react";

// ─── FB SDK global type ───────────────────────────────────────────────────────
declare global {
  interface Window {
    FB: any;
    fbAsyncInit: () => void;
  }
}

// ─── Domain types ─────────────────────────────────────────────────────────────
type PostStatus = "draft" | "scheduled" | "published" | "failed";
type ContentType = "feed" | "reels";
type Page = "dashboard" | "create" | "calendar" | "schedule" | "settings";

interface Post {
  id: string;
  type: ContentType;
  caption: string;
  hashtags: string[];
  firstComment?: string;
  slideCount: number;
  scheduledAt: Date | null;
  status: PostStatus;
  igMediaId?: string;
  errorMessage?: string;
  createdAt: Date;
  thumbnail?: string;
}

interface IGProfile {
  id: string;
  username: string;
  name: string;
  biography?: string;
  profile_picture_url: string;
  followers_count: number;
  follows_count: number;
  media_count: number;
  website?: string;
}

interface IGConnection {
  userAccessToken: string;
  pageAccessToken: string;
  igUserId: string;
  profile: IGProfile;
  connectedAt: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const DAYS_ID  = ["Sen","Sel","Rab","Kam","Jum","Sab","Min"];
const MONTHS_ID = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];

const STATUS_CFG: Record<PostStatus, { label: string; classes: string; Icon: any }> = {
  draft:     { label: "Draft",     classes: "text-amber-600 bg-amber-50 border-amber-200",   Icon: FileText },
  scheduled: { label: "Terjadwal", classes: "text-violet-600 bg-violet-50 border-violet-200", Icon: Clock3 },
  published: { label: "Published", classes: "text-emerald-600 bg-emerald-50 border-emerald-200", Icon: CheckCircle },
  failed:    { label: "Gagal",     classes: "text-red-600 bg-red-50 border-red-200",          Icon: AlertCircle },
};

const STORAGE_CONN  = "rely_studio_ig_conn";
const STORAGE_APPID = "rely_studio_meta_app_id";

// ─── Persistence ──────────────────────────────────────────────────────────────
function loadConn(): IGConnection | null {
  try { return JSON.parse(localStorage.getItem(STORAGE_CONN) || "null"); }
  catch { return null; }
}
function saveConn(c: IGConnection) { localStorage.setItem(STORAGE_CONN, JSON.stringify(c)); }
function clearConn() { localStorage.removeItem(STORAGE_CONN); }

// ─── Facebook SDK loader ──────────────────────────────────────────────────────
function loadFBSDK(appId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const init = () => {
      window.FB.init({ 
        appId, 
        cookie: true, 
        xfbml: false, 
        version: "v19.0",
        status: true 
      });
      resolve();
    };

    if (window.FB) { init(); return; }

    if (document.getElementById("fb-sdk")) {
      const check = setInterval(() => {
        if (window.FB) { clearInterval(check); init(); }
      }, 100);
      setTimeout(() => { clearInterval(check); reject(new Error("Timeout memuat Facebook SDK.")); }, 10000);
      return;
    }

    window.fbAsyncInit = init;

    const s = document.createElement("script");
    s.id = "fb-sdk";
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true;
    s.defer = true;
    s.crossOrigin = "anonymous";
    s.onerror = () => reject(new Error("Gagal memuat Facebook SDK."));
    document.head.appendChild(s);
  });
}

// ─── Graph API helper ─────────────────────────────────────────────────────────
async function fetchIGAccount(userToken: string): Promise<Omit<IGConnection, "connectedAt">> {
  const fields = "instagram_business_account{id,name,username,biography,profile_picture_url,followers_count,follows_count,media_count,website}";
  const res  = await fetch(`https://graph.facebook.com/v19.0/me/accounts?fields=name,access_token,${fields}&access_token=${userToken}`);
  const data = await res.json();

  if (data.error) throw new Error(`Meta API: ${data.error.message}`);
  if (!data.data?.length) throw new Error("Tidak ada Facebook Page ditemukan. Hubungkan akun Instagram Business ke Facebook Page terlebih dahulu.");

  const page = (data.data as any[]).find(p => p.instagram_business_account);
  if (!page) throw new Error("Tidak ada akun Instagram Business/Creator ditemukan. Akun personal tidak didukung Meta Graph API.");

  const ig: any = page.instagram_business_account;
  return {
    userAccessToken: userToken,
    pageAccessToken: page.access_token,
    igUserId: ig.id,
    profile: {
      id: ig.id,
      username: ig.username ?? "",
      name: ig.name ?? "",
      biography: ig.biography ?? "",
      profile_picture_url: ig.profile_picture_url ?? "",
      followers_count: ig.followers_count ?? 0,
      follows_count: ig.follows_count ?? 0,
      media_count: ig.media_count ?? 0,
      website: ig.website ?? "",
    },
  };
}

// ─── Utilities ────────────────────────────────────────────────────────────────
const fmtDate = (d: Date) => `${d.getDate()} ${MONTHS_ID[d.getMonth()]} ${d.getFullYear()}`;
const fmtTime = (d: Date) => d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const fmtNum  = (n: number) => n >= 1e6 ? (n/1e6).toFixed(1)+"M" : n >= 1e3 ? (n/1e3).toFixed(1)+"K" : String(n);

// ─── StatusBadge ──────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: PostStatus }) {
  const { label, classes, Icon } = STATUS_CFG[status];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${classes}`}>
      <Icon size={10} />{label}
    </span>
  );
}

// ─── TypePill ─────────────────────────────────────────────────────────────────
function TypePill({ type, slideCount }: { type: ContentType; slideCount?: number }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border ${type === "reels" ? "bg-pink-50 text-pink-600 border-pink-200" : "bg-violet-50 text-violet-600 border-violet-200"}`}>
      {type === "reels" ? <Film size={10}/> : <Image size={10}/>}
      {type === "reels" ? "Reels" : slideCount ? `Feed · ${slideCount} slide` : "Feed"}
    </span>
  );
}

// ─── IGConnectCard (shown in Dashboard when not connected) ────────────────────
function IGConnectCard({ onGoSettings }: { onGoSettings: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 bg-card border border-border rounded-2xl">
      <div className="w-16 h-16 rounded-2xl mb-4 flex items-center justify-center"
        style={{ background: "linear-gradient(135deg,#833AB4,#FD1D1D,#FCAF45)" }}>
        <Instagram size={28} className="text-white"/>
      </div>
      <h3 className="font-bold text-base mb-1">Hubungkan Instagram</h3>
      <p className="text-sm text-muted-foreground max-w-xs mb-5">
        Koneksikan akun Instagram Business atau Creator Anda untuk mulai menjadwalkan dan mempublish konten.
      </p>
      <button
        onClick={onGoSettings}
        className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-sm font-semibold hover:opacity-90 transition-all"
        style={{ background: "linear-gradient(135deg,#6C47FF,#8B5CF6)" }}
      >
        <Link2 size={15}/> Hubungkan Sekarang
      </button>
    </div>
  );
}

// ─── DASHBOARD ────────────────────────────────────────────────────────────────
function DashboardPage({
  posts, connection, setPage,
}: { posts: Post[]; connection: IGConnection | null; setPage: (p: Page) => void }) {

  const counts = {
    total:     posts.length,
    scheduled: posts.filter(p => p.status === "scheduled").length,
    published: posts.filter(p => p.status === "published").length,
    draft:     posts.filter(p => p.status === "draft").length,
  };

  const upcoming = posts
    .filter(p => p.status === "scheduled" && p.scheduledAt)
    .sort((a,b) => a.scheduledAt!.getTime() - b.scheduledAt!.getTime());

  const statCards = [
    { label:"Total Konten",  value:counts.total,     color:"#6C47FF", bg:"#EDE8FF", Icon:Layers },
    { label:"Terjadwal",     value:counts.scheduled, color:"#2563EB", bg:"#EFF6FF", Icon:Clock3 },
    { label:"Published",     value:counts.published, color:"#059669", bg:"#ECFDF5", Icon:CheckCircle },
    { label:"Draft",         value:counts.draft,     color:"#D97706", bg:"#FFFBEB", Icon:FileText },
  ];

  const ig = connection?.profile ?? null;

  return (
    <div className="p-8 space-y-8">
      <div>
        <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-1">Overview</p>
        <h1 className="text-2xl font-bold tracking-tight">
          {ig ? `Selamat datang, ${ig.name || "@"+ig.username}!` : "Selamat datang di Rely Studio!"}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {ig
            ? `Akun @${ig.username} terhubung · ${counts.scheduled} konten terjadwal`
            : "Hubungkan akun Instagram Anda untuk mulai."}
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, color, bg, Icon }) => (
          <div key={label} className="bg-card border border-border rounded-2xl p-5 flex items-start justify-between">
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-2">{label}</p>
              <p className="text-3xl font-bold" style={{ color }}>{value}</p>
            </div>
            <div className="rounded-xl p-2.5 flex-shrink-0" style={{ backgroundColor: bg }}>
              <Icon size={18} style={{ color }} />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Upcoming posts */}
        <div className="lg:col-span-3 bg-card border border-border rounded-2xl p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-semibold">Konten Mendatang</h2>
            <button onClick={() => setPage("schedule")} className="text-xs text-violet-600 hover:underline font-medium">
              Lihat semua →
            </button>
          </div>
          {upcoming.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Clock3 size={32} className="text-muted-foreground mb-3 opacity-40"/>
              <p className="text-sm font-medium">Belum ada konten terjadwal</p>
              <p className="text-xs text-muted-foreground mt-1 mb-4">Buat konten pertama Anda dan jadwalkan sekarang.</p>
              <button
                onClick={() => setPage("create")}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-90"
                style={{ background:"linear-gradient(135deg,#6C47FF,#8B5CF6)" }}
              >
                <Plus size={13}/> Buat Konten
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {upcoming.map(post => (
                <div key={post.id} className="flex items-center gap-4 p-3 rounded-xl bg-secondary/40 hover:bg-secondary transition-colors">
                  <div className="w-10 h-10 rounded-xl overflow-hidden bg-muted flex-shrink-0">
                    {post.thumbnail
                      ? <img src={post.thumbnail} alt="" className="w-full h-full object-cover"/>
                      : <div className="w-full h-full flex items-center justify-center">
                          {post.type === "reels" ? <Film size={16} className="text-muted-foreground"/> : <Image size={16} className="text-muted-foreground"/>}
                        </div>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{post.caption.slice(0,60)}…</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{fmtDate(post.scheduledAt!)} · {fmtTime(post.scheduledAt!)} WIB</p>
                  </div>
                  <TypePill type={post.type}/>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="lg:col-span-2 space-y-4">
          {/* Instagram profile card */}
          {ig ? (
            <div className="bg-card border border-border rounded-2xl p-6">
              <h2 className="font-semibold mb-4 flex items-center gap-2">
                <Instagram size={16}/>Akun Instagram
              </h2>
              <div className="flex items-center gap-3 mb-4">
                <div className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0 bg-muted">
                  {ig.profile_picture_url
                    ? <img src={ig.profile_picture_url} alt={ig.username} className="w-full h-full object-cover"/>
                    : (
                      <div className="w-full h-full flex items-center justify-center"
                        style={{ background:"linear-gradient(135deg,#833AB4,#FD1D1D,#FCAF45)" }}>
                        <Instagram size={20} className="text-white"/>
                      </div>
                    )
                  }
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-sm leading-none">@{ig.username}</p>
                  {ig.name && <p className="text-xs text-muted-foreground mt-0.5">{ig.name}</p>}
                  <p className="text-xs text-emerald-600 flex items-center gap-1 mt-1">
                    <CheckCircle size={11}/> Terhubung · Business
                  </p>
                </div>
              </div>
              {ig.biography && (
                <p className="text-xs text-muted-foreground mb-4 leading-relaxed line-clamp-2">{ig.biography}</p>
              )}
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { val: fmtNum(ig.followers_count), lbl: "Followers" },
                  { val: fmtNum(ig.follows_count),   lbl: "Following" },
                  { val: fmtNum(ig.media_count),     lbl: "Post" },
                ].map(({ val, lbl }) => (
                  <div key={lbl} className="bg-muted rounded-xl p-2.5">
                    <p className="font-bold text-sm">{val}</p>
                    <p className="text-xs text-muted-foreground">{lbl}</p>
                  </div>
                ))}
              </div>
              {ig.website && (
                <a href={ig.website} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs text-violet-600 hover:underline mt-3">
                  <ExternalLink size={11}/>{ig.website}
                </a>
              )}
            </div>
          ) : (
            <IGConnectCard onGoSettings={() => setPage("settings")}/>
          )}

          {/* Daily quota */}
          <div className="bg-card border border-border rounded-2xl p-6">
            <h2 className="font-semibold mb-3">Kuota Harian Meta API</h2>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Post hari ini</span>
                <span className="font-semibold">{counts.published} / 200</span>
              </div>
              <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all"
                  style={{ width: `${Math.min((counts.published/200)*100,100)}%`, background:"linear-gradient(90deg,#6C47FF,#FF5C87)" }}
                />
              </div>
              <p className="text-xs text-muted-foreground">Batas 200 post/hari per akun</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── CREATE ───────────────────────────────────────────────────────────────────
function CreatePage({
  onSave, connection,
}: { onSave: (p: Partial<Post>) => void; connection: IGConnection | null }) {
  const [type, setType]       = useState<ContentType>("feed");
  const [caption, setCaption] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags]       = useState<string[]>([]);
  const [firstComment, setFirstComment] = useState("");
  const [slides, setSlides]   = useState(1);
  const [date, setDate]       = useState("");
  const [time, setTime]       = useState("09:00");
  const [tz, setTz]           = useState("WIB");
  const [previews, setPreviews] = useState<string[]>([]);
  const [saving, setSaving]   = useState(false);
  const [toast, setToast]     = useState<string | null>(null);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3500); };

  const handleFiles = (files: FileList | null, index: number) => {
    if (!files?.length) return;
    const url = URL.createObjectURL(files[0]);
    setPreviews(prev => { const next = [...prev]; next[index] = url; return next; });
  };

  const addTag = () => {
    const t = tagInput.replace(/^#/, "").trim().toLowerCase();
    if (t && !tags.includes(t) && tags.length < 30) { setTags([...tags, t]); setTagInput(""); }
  };

  const save = async (status: PostStatus) => {
    if (!caption.trim()) { showToast("Caption tidak boleh kosong."); return; }
    if (status === "scheduled" && !date) { showToast("Pilih tanggal jadwal upload."); return; }
    setSaving(true);
    try {
      onSave({
        type, caption, hashtags: tags,
        firstComment: firstComment || undefined,
        slideCount: slides,
        scheduledAt: date ? new Date(`${date}T${time}`) : null,
        status,
        thumbnail: previews[0] || undefined,
      });
      showToast(status === "scheduled" ? "Konten berhasil dijadwalkan!" : "Draft berhasil disimpan.");
      setCaption(""); setTags([]); setFirstComment(""); setPreviews([]); setDate(""); setSlides(1);
    } finally { setSaving(false); }
  };

  const publishNow = async () => {
    if (!connection) { showToast("Hubungkan akun Instagram terlebih dahulu."); return; }
    if (!caption.trim()) { showToast("Caption tidak boleh kosong."); return; }
    if (previews.length === 0) { showToast("Upload media terlebih dahulu."); return; }
    showToast("Fungsi publish langsung membutuhkan Supabase Storage untuk hosting media. Gunakan mode 'Jadwalkan' untuk saat ini.");
  };

  return (
    <div className="p-8 max-w-2xl">
      {/* Toast */}
      {toast && (
        <div className="fixed top-6 right-6 z-50 bg-foreground text-background text-sm px-4 py-3 rounded-xl shadow-xl font-medium animate-fade-in">
          {toast}
        </div>
      )}

      <div className="mb-8">
        <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-1">Content Creator</p>
        <h1 className="text-2xl font-bold tracking-tight">Buat Konten Baru</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {connection ? `Publish ke @${connection.profile.username}` : "Hubungkan Instagram di Settings untuk publish."}
        </p>
      </div>

      {!connection && (
        <div className="mb-6 flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
          <AlertCircle size={16} className="text-amber-600 flex-shrink-0 mt-0.5"/>
          <p className="text-xs text-amber-700 leading-relaxed">
            Akun Instagram belum terhubung. Kamu tetap bisa menyimpan draft, tapi tidak bisa publish ke Instagram.{" "}
            <span className="font-semibold">Buka Settings untuk menghubungkan akun.</span>
          </p>
        </div>
      )}

      <div className="space-y-7">
        {/* Type */}
        <div>
          <label className="block text-sm font-semibold mb-3">Tipe Konten</label>
          <div className="flex gap-3">
            {(["feed","reels"] as ContentType[]).map(t => (
              <button key={t} onClick={() => { setType(t); setPreviews([]); }}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border-2 text-sm font-semibold transition-all ${type===t ? "border-violet-500 bg-violet-50 text-violet-700" : "border-border bg-card text-muted-foreground hover:border-violet-300"}`}>
                {t==="feed" ? <Image size={15}/> : <Film size={15}/>}
                {t==="feed" ? "Feed / Carousel" : "Reels"}
              </button>
            ))}
          </div>
        </div>

        {/* Slide count */}
        {type === "feed" && (
          <div>
            <label className="block text-sm font-semibold mb-3">Jumlah Slide</label>
            <div className="flex items-center gap-3">
              <button onClick={() => { setSlides(s => Math.max(1,s-1)); setPreviews(p => p.slice(0,-1)); }}
                className="w-9 h-9 rounded-xl border border-border flex items-center justify-center hover:bg-muted transition-colors font-bold">−</button>
              <span className="w-10 text-center font-mono font-bold text-xl">{slides}</span>
              <button onClick={() => setSlides(s => Math.min(10,s+1))}
                className="w-9 h-9 rounded-xl border border-border flex items-center justify-center hover:bg-muted transition-colors font-bold">+</button>
              <span className="text-sm text-muted-foreground">slide (maks. 10)</span>
            </div>
          </div>
        )}

        {/* Upload media */}
        <div>
          <label className="block text-sm font-semibold mb-3">Upload Media</label>
          <div className="flex gap-3 flex-wrap">
            {Array.from({ length: type==="reels" ? 1 : slides }).map((_,i) => (
              <label key={i} className="relative cursor-pointer">
                <input type="file" accept={type==="reels" ? "video/*" : "image/*"}
                  className="sr-only" onChange={e => handleFiles(e.target.files, i)}/>
                <div className={`w-24 h-24 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1.5 transition-all overflow-hidden ${previews[i] ? "border-violet-400" : "border-border bg-muted/40 hover:bg-muted"}`}>
                  {previews[i] ? (
                    type==="reels"
                      ? <div className="w-full h-full bg-black flex items-center justify-center"><Film size={24} className="text-white"/></div>
                      : <img src={previews[i]} alt="" className="w-full h-full object-cover"/>
                  ) : (
                    <>
                      <Upload size={16} className="text-muted-foreground"/>
                      <span className="text-xs text-muted-foreground text-center px-1">
                        {type==="reels" ? "Video" : `Slide ${i+1}`}
                      </span>
                    </>
                  )}
                </div>
                {previews[i] && (
                  <div className="absolute top-1 right-1 w-5 h-5 rounded-full bg-violet-600 flex items-center justify-center">
                    <CheckCircle size={11} className="text-white"/>
                  </div>
                )}
              </label>
            ))}
          </div>
        </div>

        {/* Caption */}
        <div>
          <label className="block text-sm font-semibold mb-2">Caption</label>
          <textarea value={caption} onChange={e => setCaption(e.target.value)}
            placeholder="Tulis caption yang menarik…" rows={5} maxLength={2200}
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all placeholder:text-muted-foreground"/>
          <p className="text-xs text-muted-foreground mt-1 text-right">{caption.length} / 2200</p>
        </div>

        {/* Hashtags */}
        <div>
          <label className="block text-sm font-semibold mb-2">Hashtag</label>
          <div className="flex gap-2 flex-wrap mb-3 min-h-[28px]">
            {tags.map(tag => (
              <span key={tag} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100 text-violet-700 text-xs font-semibold">
                #{tag}
                <button onClick={() => setTags(tags.filter(h => h!==tag))} className="hover:text-red-500 transition-colors"><X size={11}/></button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={tagInput} onChange={e => setTagInput(e.target.value)}
              onKeyDown={e => e.key==="Enter" && (e.preventDefault(), addTag())}
              placeholder="#tambahhashtag"
              className="flex-1 rounded-xl border border-border bg-card px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all placeholder:text-muted-foreground"/>
            <button onClick={addTag}
              className="px-4 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-semibold hover:bg-violet-700 transition-colors">Tambah</button>
          </div>
          <p className="text-xs text-muted-foreground mt-1">{tags.length} / 30 hashtag</p>
        </div>

        {/* First comment */}
        <div>
          <label className="block text-sm font-semibold mb-1">
            First Comment <span className="text-muted-foreground font-normal text-xs">(opsional)</span>
          </label>
          <p className="text-xs text-muted-foreground mb-2">Komentar pertama otomatis setelah post dipublish.</p>
          <textarea value={firstComment} onChange={e => setFirstComment(e.target.value)}
            placeholder="Tulis komentar pertama untuk engagement boost…" rows={2}
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all placeholder:text-muted-foreground"/>
        </div>

        {/* Schedule */}
        <div>
          <label className="block text-sm font-semibold mb-3">Jadwal Upload</label>
          <div className="flex gap-3 flex-wrap">
            <div className="flex-1 min-w-[160px]">
              <p className="text-xs text-muted-foreground mb-1.5">Tanggal</p>
              <input type="date" value={date} onChange={e => setDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all"/>
            </div>
            <div className="min-w-[120px]">
              <p className="text-xs text-muted-foreground mb-1.5">Jam</p>
              <input type="time" value={time} onChange={e => setTime(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all"/>
            </div>
            <div className="min-w-[110px]">
              <p className="text-xs text-muted-foreground mb-1.5">Timezone</p>
              <select value={tz} onChange={e => setTz(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all">
                <option>WIB</option><option>WITA</option><option>WIT</option>
              </select>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <button onClick={() => save("draft")} disabled={saving}
            className="flex-1 py-3 rounded-xl border-2 border-border text-sm font-semibold hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 transition-all disabled:opacity-50">
            Simpan Draft
          </button>
          {connection && (
            <button onClick={publishNow} disabled={saving}
              className="flex-1 py-3 rounded-xl border-2 border-violet-400 text-violet-700 bg-violet-50 text-sm font-semibold hover:bg-violet-100 transition-all disabled:opacity-50 flex items-center justify-center gap-2">
              <Send size={14}/> Publish Sekarang
            </button>
          )}
          <button onClick={() => save("scheduled")} disabled={saving}
            className="flex-1 py-3 rounded-xl text-white text-sm font-semibold transition-all hover:opacity-90 disabled:opacity-50 flex items-center justify-center gap-2"
            style={{ background:"linear-gradient(135deg,#6C47FF,#8B5CF6)" }}>
            <Zap size={16}/>{saving ? "Menyimpan…" : "Jadwalkan"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── CALENDAR ─────────────────────────────────────────────────────────────────
function CalendarPage({ posts }: { posts: Post[] }) {
  const [current, setCurrent] = useState(new Date());
  const [selected, setSelected] = useState<number | null>(null);
  const year = current.getFullYear();
  const month = current.getMonth();

  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstDow }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const byDay = useMemo(() => {
    const map: Record<number, Post[]> = {};
    posts.forEach(p => {
      if (!p.scheduledAt) return;
      const d = p.scheduledAt;
      if (d.getFullYear() === year && d.getMonth() === month) {
        const day = d.getDate();
        (map[day] = map[day] || []).push(p);
      }
    });
    return map;
  }, [posts, year, month]);

  const today = new Date();
  const STATUS_DOT: Record<PostStatus, string> = { scheduled:"#6C47FF", published:"#059669", draft:"#D97706", failed:"#DC2626" };

  return (
    <div className="p-8">
      <div className="mb-8">
        <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-1">Content Calendar</p>
        <h1 className="text-2xl font-bold tracking-tight">Kalender Konten</h1>
        <p className="text-sm text-muted-foreground mt-1">Visualisasi jadwal konten Instagram bulanan.</p>
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-card border border-border rounded-2xl p-6">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => { setCurrent(new Date(year,month-1,1)); setSelected(null); }}
              className="w-9 h-9 rounded-xl border border-border flex items-center justify-center hover:bg-muted transition-colors">
              <ChevronLeft size={16}/>
            </button>
            <h2 className="font-bold text-lg">{MONTHS_ID[month]} {year}</h2>
            <button onClick={() => { setCurrent(new Date(year,month+1,1)); setSelected(null); }}
              className="w-9 h-9 rounded-xl border border-border flex items-center justify-center hover:bg-muted transition-colors">
              <ChevronRight size={16}/>
            </button>
          </div>
          <div className="grid grid-cols-7 mb-1">
            {DAYS_ID.map(d => (
              <div key={d} className="text-center text-xs font-mono font-semibold text-muted-foreground py-2 uppercase tracking-wider">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, i) => {
              if (!day) return <div key={i}/>;
              const isToday = today.getDate()===day && today.getMonth()===month && today.getFullYear()===year;
              const isSel = selected===day;
              const dayPosts = byDay[day] || [];
              return (
                <button key={i} onClick={() => setSelected(isSel ? null : day)}
                  className={`relative flex flex-col items-center gap-1 py-2 rounded-xl transition-all ${isSel ? "bg-violet-600 text-white shadow-md" : isToday ? "bg-violet-100 text-violet-700" : "hover:bg-muted"}`}>
                  <span className="text-sm font-semibold">{day}</span>
                  {dayPosts.length > 0 && (
                    <div className="flex gap-0.5 flex-wrap justify-center">
                      {dayPosts.slice(0,3).map((p,j) => (
                        <div key={j} className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: isSel ? "white" : STATUS_DOT[p.status] }}/>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex gap-5 mt-5 pt-5 border-t border-border flex-wrap">
            {(Object.entries(STATUS_DOT) as [PostStatus, string][]).map(([s, color]) => (
              <div key={s} className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: color }}/>
                <span className="text-xs text-muted-foreground">{STATUS_CFG[s].label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="bg-card border border-border rounded-2xl p-6">
          {selected && byDay[selected] ? (
            <>
              <h3 className="font-bold mb-4">{selected} {MONTHS_ID[month]} {year}</h3>
              <div className="space-y-3">
                {byDay[selected].map(post => (
                  <div key={post.id} className="p-4 rounded-xl border border-border">
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <TypePill type={post.type}/><StatusBadge status={post.status}/>
                    </div>
                    <p className="text-xs leading-relaxed line-clamp-3">{post.caption}</p>
                    <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                      <Clock size={11}/>{fmtTime(post.scheduledAt!)} WIB
                    </p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <Calendar size={36} className="text-muted-foreground mb-3 opacity-40"/>
              <p className="text-sm font-semibold">Pilih tanggal</p>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Klik tanggal untuk melihat konten terjadwal.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── SCHEDULE LIST ────────────────────────────────────────────────────────────
function SchedulePage({ posts, setPosts }: { posts: Post[]; setPosts: (p: Post[]) => void }) {
  const [filter, setFilter] = useState<PostStatus | "all">("all");
  const [search, setSearch]  = useState("");

  const filtered = posts.filter(p => {
    const ms = filter === "all" || p.status === filter;
    const mq = p.caption.toLowerCase().includes(search.toLowerCase()) ||
      p.hashtags.some(h => h.includes(search.toLowerCase()));
    return ms && mq;
  });

  const del = (id: string) => setPosts(posts.filter(p => p.id !== id));
  const retry = (id: string) => setPosts(posts.map(p => p.id===id ? { ...p, status:"scheduled", errorMessage:undefined } : p));

  return (
    <div className="p-8">
      <div className="mb-8">
        <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-1">Content Manager</p>
        <h1 className="text-2xl font-bold tracking-tight">Semua Konten</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {posts.length} konten total · {posts.filter(p => p.status==="scheduled").length} terjadwal
        </p>
      </div>

      <div className="flex flex-wrap gap-3 mb-6 items-center">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari konten…"
            className="pl-9 pr-4 py-2.5 rounded-xl border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all placeholder:text-muted-foreground"/>
        </div>
        <div className="flex gap-2 flex-wrap">
          {(["all","draft","scheduled","published","failed"] as const).map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all border ${filter===f ? "border-violet-500 bg-violet-50 text-violet-700" : "border-border bg-card text-muted-foreground hover:border-violet-300"}`}>
              {f==="all" ? "Semua" : STATUS_CFG[f].label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-24 text-muted-foreground">
          <FileText size={40} className="mx-auto mb-3 opacity-25"/>
          <p className="text-sm font-medium">
            {posts.length === 0 ? "Belum ada konten" : "Tidak ada konten yang cocok"}
          </p>
          <p className="text-xs mt-1">
            {posts.length === 0 ? "Buat konten pertama Anda dari menu Buat Konten." : "Coba filter lain."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(post => (
            <div key={post.id}
              className="bg-card border border-border rounded-2xl p-5 flex items-start gap-4 hover:border-violet-300 transition-all group">
              <div className="w-14 h-14 rounded-xl overflow-hidden bg-muted flex-shrink-0">
                {post.thumbnail
                  ? <img src={post.thumbnail} alt="" className="w-full h-full object-cover"/>
                  : <div className="w-full h-full flex items-center justify-center">
                      {post.type==="reels" ? <Film size={20} className="text-muted-foreground"/> : <Image size={20} className="text-muted-foreground"/>}
                    </div>
                }
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2 flex-wrap">
                  <StatusBadge status={post.status}/><TypePill type={post.type} slideCount={post.slideCount}/>
                </div>
                <p className="text-sm leading-relaxed line-clamp-2 mb-2">{post.caption}</p>
                <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
                  {post.scheduledAt && <span className="flex items-center gap-1"><Clock3 size={11}/>{fmtDate(post.scheduledAt)} · {fmtTime(post.scheduledAt)} WIB</span>}
                  <span className="flex items-center gap-1"><Hash size={11}/>{post.hashtags.length} hashtag</span>
                  {post.firstComment && <span className="flex items-center gap-1"><MessageSquare size={11}/>First comment</span>}
                  {post.errorMessage && <span className="flex items-center gap-1 text-red-500"><AlertCircle size={11}/>{post.errorMessage}</span>}
                </div>
              </div>
              <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 pt-1">
                <button title="Edit" className="w-8 h-8 rounded-lg border border-border flex items-center justify-center hover:bg-muted transition-colors"><Edit2 size={13}/></button>
                {post.status==="failed" && (
                  <button title="Coba lagi" onClick={() => retry(post.id)}
                    className="w-8 h-8 rounded-lg border border-violet-300 bg-violet-50 text-violet-600 flex items-center justify-center hover:bg-violet-600 hover:text-white transition-colors">
                    <Send size={13}/>
                  </button>
                )}
                <button title="Hapus" onClick={() => del(post.id)}
                  className="w-8 h-8 rounded-lg border border-red-200 bg-red-50 text-red-500 flex items-center justify-center hover:bg-red-500 hover:text-white transition-colors">
                  <Trash2 size={13}/>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── SETTINGS ─────────────────────────────────────────────────────────────────
function SettingsPage({
  connection, onConnect, onDisconnect,
}: { connection: IGConnection | null; onConnect: (c: IGConnection) => void; onDisconnect: () => void }) {
  const [appId, setAppId]         = useState(() => localStorage.getItem(STORAGE_APPID) || "");
  const [status, setStatus]       = useState<"idle"|"loading"|"error">("idle");
  const [errMsg, setErrMsg]       = useState("");
  const [showToken, setShowToken] = useState(false);
  const [notif, setNotif]         = useState(true);
  const [tz, setTz]               = useState("WIB (UTC+7) — Waktu Indonesia Barat");
  const [copied, setCopied]       = useState(false);

  const saveAppId = () => {
    localStorage.setItem(STORAGE_APPID, appId.trim());
  };

  const handleConnect = async () => {
    const id = appId.trim();
    if (!id) { setErrMsg("Masukkan Meta App ID terlebih dahulu."); setStatus("error"); return; }
    setStatus("loading"); setErrMsg("");
    try {
      await loadFBSDK(id);
      localStorage.setItem(STORAGE_APPID, id);
    } catch (e: any) {
      setErrMsg(e.message || "Gagal memuat Facebook SDK."); setStatus("error"); return;
    }

    const handleFBResponse = (resp: any) => {
      if (!resp.authResponse) {
        setErrMsg("Login dibatalkan atau gagal."); setStatus("error"); return;
      }
      fetchIGAccount(resp.authResponse.accessToken)
        .then(data => {
          const conn: IGConnection = { ...data, connectedAt: new Date().toISOString() };
          saveConn(conn);
          onConnect(conn);
          setStatus("idle");
        })
        .catch((e: any) => {
          setErrMsg(e.message || "Gagal mengambil data Instagram."); setStatus("error");
        });
    };

    window.FB.login(handleFBResponse, {
      scope: "pages_show_list,instagram_basic,instagram_content_publish,instagram_manage_comments,pages_read_engagement",
    });
  };

  const handleDisconnect = () => {
    clearConn();
    onDisconnect();
    if (window.FB) window.FB.logout?.(() => {});
  };

  const copyToken = () => {
    if (connection) { navigator.clipboard.writeText(connection.pageAccessToken); setCopied(true); setTimeout(() => setCopied(false), 2000); }
  };

  const ig = connection?.profile;

  return (
    <div className="p-8 max-w-2xl">
      <div className="mb-8">
        <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-1">Pengaturan</p>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Konfigurasi koneksi Instagram dan preferensi aplikasi.</p>
      </div>

      <div className="space-y-6">
        {/* ── Meta App Config ── */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <h2 className="font-semibold mb-1 flex items-center gap-2"><Key size={16}/> Meta App Configuration</h2>
          <p className="text-xs text-muted-foreground mb-5">
            Diperlukan untuk menghubungkan akun Instagram Business via Meta Graph API.{" "}
            <a href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer"
              className="text-violet-600 hover:underline inline-flex items-center gap-0.5">
              Buat Meta App <ExternalLink size={10}/>
            </a>
          </p>

          {/* Setup steps */}
          <div className="mb-5 p-4 rounded-xl bg-violet-50 border border-violet-200 space-y-2">
            <p className="text-xs font-semibold text-violet-700 mb-2">Langkah Setup:</p>
            {[
              "Buat Meta Developer App di developers.facebook.com",
              "Tambahkan produk Instagram Graph API ke App kamu",
              "Di App Settings → Basic, copy App ID",
              "Di Valid OAuth Redirect URIs, tambahkan URL aplikasi ini",
              "Tambah dirimu sebagai Tester/Developer di App Roles",
              "Pastikan akun Instagram berstatus Business/Creator & terhubung ke Facebook Page",
            ].map((step, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="w-4 h-4 rounded-full bg-violet-600 text-white text-xs flex items-center justify-center flex-shrink-0 mt-0.5 font-bold">{i+1}</span>
                <p className="text-xs text-violet-800 leading-relaxed">{step}</p>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-muted-foreground font-medium mb-1.5">Meta App ID</label>
              <div className="flex gap-2">
                <input value={appId} onChange={e => setAppId(e.target.value)}
                  placeholder="123456789012345"
                  className="flex-1 rounded-xl border border-border bg-muted px-4 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all placeholder:text-muted-foreground"/>
              </div>
            </div>

            {status === "error" && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200">
                <AlertCircle size={14} className="text-red-500 flex-shrink-0 mt-0.5"/>
                <p className="text-xs text-red-600 leading-relaxed">{errMsg}</p>
              </div>
            )}

            {!connection ? (
              <button onClick={handleConnect} disabled={status==="loading"}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-white text-sm font-semibold hover:opacity-90 transition-all disabled:opacity-60"
                style={{ background:"linear-gradient(135deg,#833AB4,#FD1D1D,#FCAF45)" }}>
                {status==="loading" ? <><RefreshCw size={15} className="animate-spin"/>Menghubungkan…</> : <><LogIn size={15}/>Login dengan Facebook & Hubungkan Instagram</>}
              </button>
            ) : (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <CheckCircle size={15} className="text-emerald-600 flex-shrink-0"/>
                <p className="text-xs text-emerald-700 font-medium flex-1">Terhubung ke @{ig?.username}</p>
                <button onClick={handleConnect} title="Refresh profil"
                  className="w-7 h-7 rounded-lg bg-emerald-100 hover:bg-emerald-200 flex items-center justify-center transition-colors">
                  <RefreshCw size={12} className="text-emerald-700"/>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── Connected account detail ── */}
        {connection && ig && (
          <div className="bg-card border border-border rounded-2xl p-6">
            <h2 className="font-semibold mb-4 flex items-center gap-2"><Instagram size={16}/> Akun Terhubung</h2>

            {/* Profile */}
            <div className="flex items-center gap-4 p-4 rounded-xl bg-muted/50 mb-5">
              <div className="w-14 h-14 rounded-full overflow-hidden flex-shrink-0 bg-muted">
                {ig.profile_picture_url
                  ? <img src={ig.profile_picture_url} alt={ig.username} className="w-full h-full object-cover"/>
                  : <div className="w-full h-full flex items-center justify-center"
                      style={{ background:"linear-gradient(135deg,#833AB4,#FD1D1D,#FCAF45)" }}>
                      <Instagram size={22} className="text-white"/>
                    </div>
                }
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-bold">@{ig.username}</p>
                {ig.name && <p className="text-sm text-muted-foreground">{ig.name}</p>}
                {ig.biography && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{ig.biography}</p>}
                <div className="flex gap-4 mt-2">
                  <span className="text-xs font-semibold">{fmtNum(ig.followers_count)} <span className="text-muted-foreground font-normal">followers</span></span>
                  <span className="text-xs font-semibold">{fmtNum(ig.follows_count)} <span className="text-muted-foreground font-normal">following</span></span>
                  <span className="text-xs font-semibold">{fmtNum(ig.media_count)} <span className="text-muted-foreground font-normal">posts</span></span>
                </div>
              </div>
            </div>

            {/* Technical info */}
            <div className="space-y-3 mb-5">
              <div>
                <p className="text-xs text-muted-foreground font-medium mb-1.5">Instagram User ID</p>
                <input readOnly value={ig.id} className="w-full rounded-xl border border-border bg-muted px-4 py-2.5 text-sm font-mono"/>
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium mb-1.5">Page Access Token</p>
                <div className="flex gap-2">
                  <input readOnly type={showToken ? "text" : "password"}
                    value={connection.pageAccessToken}
                    className="flex-1 rounded-xl border border-border bg-muted px-4 py-2.5 text-sm font-mono min-w-0"/>
                  <button onClick={() => setShowToken(!showToken)}
                    className="w-10 h-10 rounded-xl border border-border bg-card flex items-center justify-center hover:bg-muted transition-colors flex-shrink-0">
                    {showToken ? <EyeOff size={14}/> : <Eye size={14}/>}
                  </button>
                  <button onClick={copyToken}
                    className="w-10 h-10 rounded-xl border border-border bg-card flex items-center justify-center hover:bg-muted transition-colors flex-shrink-0">
                    {copied ? <CheckCircle size={14} className="text-emerald-600"/> : <Copy size={14}/>}
                  </button>
                </div>
                <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
                  <AlertCircle size={11}/>
                  Token berlaku ~2 jam. Untuk production, gunakan long-lived token via backend.
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground font-medium mb-1.5">Terhubung sejak</p>
                <input readOnly
                  value={new Date(connection.connectedAt).toLocaleString("id-ID")}
                  className="w-full rounded-xl border border-border bg-muted px-4 py-2.5 text-sm"/>
              </div>
            </div>

            <button onClick={handleDisconnect}
              className="w-full py-2.5 rounded-xl border border-red-200 text-red-500 text-sm font-semibold hover:bg-red-50 transition-colors flex items-center justify-center gap-2">
              <WifiOff size={14}/> Disconnect Akun
            </button>
          </div>
        )}

        {/* ── Preferences ── */}
        <div className="bg-card border border-border rounded-2xl p-6">
          <h2 className="font-semibold mb-5 flex items-center gap-2"><Settings size={16}/> Preferensi</h2>
          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium mb-2">Timezone Default</label>
              <select value={tz} onChange={e => setTz(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400/40 focus:border-violet-400 transition-all">
                <option>WIB (UTC+7) — Waktu Indonesia Barat</option>
                <option>WITA (UTC+8) — Waktu Indonesia Tengah</option>
                <option>WIT (UTC+9) — Waktu Indonesia Timur</option>
              </select>
            </div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Notifikasi Email</p>
                <p className="text-xs text-muted-foreground mt-0.5">Terima email ketika konten berhasil atau gagal dipublish.</p>
              </div>
              <button onClick={() => setNotif(!notif)}
                className={`relative flex-shrink-0 w-11 h-6 rounded-full transition-colors ${notif ? "bg-violet-600" : "bg-muted"}`}>
                <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${notif ? "left-6" : "left-1"}`}/>
              </button>
            </div>
          </div>
        </div>

        <button onClick={saveAppId}
          className="w-full py-3 rounded-xl text-white text-sm font-semibold transition-all hover:opacity-90"
          style={{ background:"linear-gradient(135deg,#6C47FF,#8B5CF6)" }}>
          Simpan Pengaturan
        </button>
      </div>
    </div>
  );
}

// ─── NAV ──────────────────────────────────────────────────────────────────────
const NAV: { id: Page; label: string; Icon: any }[] = [
  { id:"dashboard", label:"Dashboard",    Icon:LayoutDashboard },
  { id:"create",    label:"Buat Konten",  Icon:Plus },
  { id:"calendar",  label:"Kalender",     Icon:Calendar },
  { id:"schedule",  label:"Semua Konten", Icon:FileText },
  { id:"settings",  label:"Settings",     Icon:Settings },
];

// ─── APP ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [page, setPage]           = useState<Page>("dashboard");
  const [posts, setPosts]         = useState<Post[]>([]);
  const [open, setOpen]           = useState(true);
  const [connection, setConnection] = useState<IGConnection | null>(loadConn);

  // Re-init FB SDK on mount if we have a stored App ID
  useEffect(() => {
    const id = localStorage.getItem(STORAGE_APPID);
    if (id && !window.FB) loadFBSDK(id).catch(() => {});
  }, []);

  const handleSave = useCallback((draft: Partial<Post>) => {
    const post: Post = {
      id: String(Date.now()),
      type: draft.type ?? "feed",
      caption: draft.caption ?? "",
      hashtags: draft.hashtags ?? [],
      firstComment: draft.firstComment,
      slideCount: draft.slideCount ?? 1,
      scheduledAt: draft.scheduledAt ?? null,
      status: draft.status ?? "draft",
      createdAt: new Date(),
      thumbnail: draft.thumbnail,
    };
    setPosts(prev => [post, ...prev]);
    setPage("schedule");
  }, []);

  const ig = connection?.profile;

  return (
    <div className="flex h-screen overflow-hidden" style={{ fontFamily:"'Plus Jakarta Sans','Inter',sans-serif" }}>
      {/* Sidebar */}
      <aside
        className={`flex-shrink-0 flex flex-col transition-all duration-300 ease-in-out ${open ? "w-60" : "w-[60px]"}`}
        style={{ backgroundColor:"#0F0D1E" }}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-5" style={{ borderBottom:"1px solid rgba(255,255,255,0.07)" }}>
          <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
            style={{ background:"linear-gradient(135deg,#6C47FF,#FF5C87)" }}>
            <Zap size={15} className="text-white"/>
          </div>
          {open && (
            <div className="min-w-0">
              <p className="font-bold text-white text-sm leading-none tracking-tight">Rely Studio</p>
              <p className="text-xs mt-0.5" style={{ color:"rgba(255,255,255,0.4)" }}>Content Planner</p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {NAV.map(({ id, label, Icon }) => (
            <button key={id} onClick={() => setPage(id)} title={!open ? label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                page===id ? "bg-violet-600 text-white" : "text-white/50 hover:bg-white/8 hover:text-white/90"
              }`}>
              <Icon size={17} className="flex-shrink-0"/>
              {open && label}
            </button>
          ))}
        </nav>

        {/* User */}
        <div className="px-3 py-4" style={{ borderTop:"1px solid rgba(255,255,255,0.07)" }}>
          <div className="flex items-center gap-3 px-2">
            {ig?.profile_picture_url ? (
              <img src={ig.profile_picture_url} alt={ig.username}
                className="w-8 h-8 rounded-full flex-shrink-0 object-cover"/>
            ) : (
              <div className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold text-white"
                style={{ background:"linear-gradient(135deg,#6C47FF,#FF5C87)" }}>
                {ig ? ig.username[0]?.toUpperCase() : "RS"}
              </div>
            )}
            {open && (
              <div className="min-w-0">
                <p className="text-white text-xs font-semibold leading-none">
                  {ig ? `@${ig.username}` : "Rely Studio"}
                </p>
                <p className="text-xs mt-0.5 truncate" style={{ color:"rgba(255,255,255,0.35)" }}>
                  {ig ? "Instagram Business" : "Belum terhubung"}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden bg-background">
        {/* Topbar */}
        <header className="flex-shrink-0 flex items-center justify-between px-6 py-3.5 border-b border-border bg-card">
          <button onClick={() => setOpen(!open)}
            className="w-9 h-9 rounded-xl border border-border flex items-center justify-center hover:bg-muted transition-colors">
            <Menu size={16}/>
          </button>
          <div className="flex items-center gap-2">
            {!connection && (
              <button onClick={() => setPage("settings")}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-violet-300 text-violet-700 bg-violet-50 text-xs font-semibold hover:bg-violet-100 transition-colors">
                <Link2 size={13}/> Hubungkan Instagram
              </button>
            )}
            <button className="relative w-9 h-9 rounded-xl border border-border flex items-center justify-center hover:bg-muted transition-colors">
              <Bell size={16}/>
              {posts.some(p => p.status==="failed") && (
                <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-red-500"/>
              )}
            </button>
            <button onClick={() => setPage("create")}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-sm font-semibold transition-all hover:opacity-90"
              style={{ background:"linear-gradient(135deg,#6C47FF,#8B5CF6)" }}>
              <Plus size={15}/> Buat Konten
            </button>
          </div>
        </header>

        {/* Pages */}
        <main className="flex-1 overflow-y-auto" style={{ scrollbarWidth:"thin", scrollbarColor:"rgba(108,71,255,0.2) transparent" }}>
          {page==="dashboard" && <DashboardPage posts={posts} connection={connection} setPage={setPage}/>}
          {page==="create"    && <CreatePage onSave={handleSave} connection={connection}/>}
          {page==="calendar"  && <CalendarPage posts={posts}/>}
          {page==="schedule"  && <SchedulePage posts={posts} setPosts={setPosts}/>}
          {page==="settings"  && (
            <SettingsPage
              connection={connection}
              onConnect={setConnection}
              onDisconnect={() => setConnection(null)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
