import React, { useState, useEffect, useRef } from 'react';
import { db, auth } from './firebase';
import {
  collection, addDoc, onSnapshot, doc,
  updateDoc, serverTimestamp, setDoc, getDoc,
  increment, arrayUnion, query, where, getDocs, writeBatch, deleteDoc
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendEmailVerification, onAuthStateChanged, signOut,
  updatePassword, EmailAuthProvider, reauthenticateWithCredential,
  sendPasswordResetEmail
} from 'firebase/auth';
import {
  Heart, RefreshCw, User, PlusCircle, MessageCircle,
  TrendingUp, MapPin, Send, X, Star, Settings,
  CheckCircle, Award, MessageSquare, Search, Filter,
  ChevronDown, Package, Medal, ShieldCheck, HandHeart,
  Coins, ImageIcon, Sparkles, ChevronRight, Mail,
  ArrowUpDown, Camera
} from 'lucide-react';

// --- 設定 ---
const PUBLISH_CATEGORIES = ["家電家具", "服飾配件", "母嬰用品", "書籍文具", "3C電子", "食品飲品", "其他"];
const ITEM_CATEGORIES   = ["全部", "家電家具", "服飾配件", "母嬰用品", "書籍文具", "3C電子", "食品飲品", "其他"];
const REGIONS = ["全台灣", "台北市", "新北市", "桃園市", "台中市", "台南市", "高雄市", "其他"];
const TYPE_TABS = [
  { val: 'all',      label: '全部' },
  { val: 'give',     label: '給物' },
  { val: 'exchange', label: '交換' },
  { val: 'wish',     label: '許願' },
  { val: 'charity',  label: '公益專區', special: true },
];
const appId = 'barterdotcom';

// --- 圖片上傳 ---
const uploadImage = async (file) => {
  const cloudName    = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || cloudName === 'your_cloud_name' || !file)
    return `https://picsum.photos/seed/${Math.random()}/600/400`;
  const fd = new FormData();
  fd.append('file', file);
  fd.append('upload_preset', uploadPreset);
  const res  = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: 'POST', body: fd });
  const data = await res.json();
  return data.secure_url;
};

const typeLabel = (type, isCharity) => {
  if (isCharity && type === 'give') return {
    text: '公益專區', color: 'bg-emerald-600',
    extra: { text: '給物', color: 'bg-orange-500' }
  };
  if (isCharity) return { text: '公益專區', color: 'bg-emerald-600' };
  if (type === 'give')     return { text: '給物',   color: 'bg-orange-500' };
  if (type === 'exchange') return { text: '交換',   color: 'bg-purple-500' };
  if (type === 'wish')     return { text: '許願',   color: 'bg-blue-500' };
  return { text: type, color: 'bg-stone-500' };
};

// 72小時內公益給物是否對此用戶可見
const isCharityGiveVisible = (item, userIsCharity) => {
  if (!item.isCharity || item.type !== 'give') return true;
  const createdMs = (item.createdAt?.seconds || 0) * 1000;
  const elapsed   = Date.now() - createdMs;
  if (elapsed >= 72 * 60 * 60 * 1000) return true; // 超過72小時全開放
  return userIsCharity; // 72小時內只有公益帳號可見
};

// ========================
// 登入 / 註冊 / 忘記密碼
// ========================
const AuthPage = () => {
  const [mode, setMode]   = useState('login'); // login | register | forgot
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [isCharity, setIsCharity] = useState(false);
  const [error, setError]     = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  const reset = (nextMode) => { setMode(nextMode); setError(''); setMessage(''); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setMessage(''); setLoading(true);
    try {
      if (mode === 'login') {
        const { user } = await signInWithEmailAndPassword(auth, email, password);
        if (!user.emailVerified) { await signOut(auth); setError('請先驗證您的 Email，再登入。'); }
      } else if (mode === 'register') {
        if (!nickname.trim()) { setError('請填寫暱稱'); setLoading(false); return; }
        const { user } = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data'), {
          points: 500, name: nickname.trim(), bio: '', rating: 0,
          dealCount: 0, reviews: [], isCharity, orgName: isCharity ? nickname.trim() : '', email: user.email
        });
        // 寫入管理員可查詢的用戶列表
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'usersList', user.uid), {
          name: nickname.trim(), email: user.email, isCharity,
          joinedAt: serverTimestamp(), suspended: false
        });
        await sendEmailVerification(user);
        await signOut(auth);
        setMessage('註冊成功！請到 Email 收取驗證信，驗證後即可登入。');
      } else {
        await sendPasswordResetEmail(auth, email);
        setMessage('密碼重設信已寄出！請檢查 Email（包含垃圾郵件夾）。');
      }
    } catch (err) {
      if (err.code === 'auth/email-already-in-use') setError('此 Email 已被註冊。');
      else if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') setError('密碼錯誤，請再試一次。');
      else if (err.code === 'auth/user-not-found') setError('此 Email 尚未註冊。');
      else if (err.code === 'auth/weak-password') setError('密碼至少需要 6 個字元。');
      else setError('發生錯誤，請稍後再試。');
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-[3rem] p-10 w-full max-w-md shadow-2xl border border-stone-100">
        <div className="flex items-center justify-center gap-2 mb-8">
          <RefreshCw size={28} className="text-emerald-500" />
          <span className="font-black text-emerald-800 text-2xl">循環生活</span>
        </div>
        <h2 className="text-2xl font-black text-stone-800 text-center mb-2">
          {mode === 'login' ? '登入帳號' : mode === 'register' ? '建立帳號' : '重設密碼'}
        </h2>
        {mode === 'forgot' && <p className="text-stone-400 text-sm text-center font-bold mb-6">輸入註冊時的 Email，我們將寄送重設連結</p>}
        <div className="mb-6" />
        <form onSubmit={handleSubmit} className="space-y-4">
          <input type="email" required placeholder="Email" value={email} onChange={e => setEmail(e.target.value)}
            className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-bold text-sm" />
          {mode !== 'forgot' && (
            <input type="password" required placeholder="密碼（至少 6 個字元）" value={password} onChange={e => setPassword(e.target.value)}
              className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-bold text-sm" />
          )}
          {mode === 'register' && (
            <>
              <input type="text" required placeholder="暱稱（顯示給其他用戶）" value={nickname} onChange={e => setNickname(e.target.value)}
                className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-bold text-sm" />
              <label className="flex items-center gap-4 p-5 bg-rose-50 rounded-2xl cursor-pointer border-2 border-transparent hover:border-rose-200 transition-all">
                <input type="checkbox" checked={isCharity} onChange={e => setIsCharity(e.target.checked)} className="w-5 h-5 accent-rose-600" />
                <div>
                  <p className="text-sm font-black text-rose-800">我是公益 / 社福單位</p>
                  <p className="text-[10px] text-rose-400">帳號將顯示公益標章（認證流程待補充）</p>
                </div>
              </label>
            </>
          )}
          {error   && <p className="text-red-500 text-sm font-bold text-center">{error}</p>}
          {message && <p className="text-emerald-600 text-sm font-bold text-center leading-relaxed">{message}</p>}
          <button type="submit" disabled={loading}
            className="w-full py-5 bg-emerald-700 text-white rounded-3xl font-black text-lg shadow-xl disabled:opacity-50">
            {loading ? '處理中...' : mode === 'login' ? '登入' : mode === 'register' ? '註冊' : '寄送重設信'}
          </button>
        </form>
        <div className="flex justify-between mt-4">
          {mode === 'login' && (
            <>
              <button onClick={() => reset('register')} className="text-sm text-stone-400 font-bold">還沒有帳號？點此註冊</button>
              <button onClick={() => reset('forgot')}   className="text-sm text-emerald-600 font-bold hover:text-emerald-800">忘記密碼？</button>
            </>
          )}
          {mode === 'register' && (
            <button onClick={() => reset('login')} className="text-sm text-stone-400 font-bold">已有帳號？點此登入</button>
          )}
          {mode === 'forgot' && (
            <button onClick={() => reset('login')} className="text-sm text-stone-400 font-bold">← 返回登入</button>
          )}
        </div>
      </div>
    </div>
  );
};

// ========================
// 聯絡管理員 Modal
// ========================
const ContactModal = ({ user, profile, onClose }) => {
  const [msg, setMsg]       = useState('');
  const [sent, setSent]     = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSend = async () => {
    if (!msg.trim()) return;
    setLoading(true);
    await addDoc(collection(db, 'artifacts', appId, 'adminMessages'), {
      fromName:  profile.name,
      fromEmail: user.email,
      fromUid:   user.uid,
      message:   msg.trim(),
      time:      serverTimestamp(),
      read:      false,
    });
    setSent(true);
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-stone-900/70 backdrop-blur-md z-[400] flex items-center justify-center p-6">
      <div className="bg-white w-full max-w-md rounded-[3rem] p-10 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="text-2xl font-black text-stone-800">聯絡管理員</h3>
          <button onClick={onClose} className="text-stone-300 hover:text-stone-600"><X size={24} /></button>
        </div>
        {sent ? (
          <div className="text-center py-8 space-y-4">
            <CheckCircle size={48} className="mx-auto text-emerald-500" />
            <p className="font-black text-stone-700 text-lg">訊息已送出！</p>
            <p className="text-stone-400 text-sm font-bold">管理員將盡快回覆您。</p>
            <button onClick={onClose} className="mt-4 px-8 py-3 bg-emerald-700 text-white rounded-2xl font-black">關閉</button>
          </div>
        ) : (
          <>
            <p className="text-stone-400 text-sm font-bold">有任何問題或建議，歡迎留言給我們。</p>
            <textarea value={msg} onChange={e => setMsg(e.target.value)} placeholder="請輸入您的問題或建議..."
              className="w-full p-6 bg-stone-50 rounded-2xl outline-none border-none font-medium h-40 resize-none text-sm" />
            <div className="flex gap-3">
              <button onClick={onClose} className="flex-1 py-4 bg-stone-100 text-stone-400 rounded-2xl font-black">取消</button>
              <button onClick={handleSend} disabled={loading || !msg.trim()}
                className="flex-1 py-4 bg-emerald-700 text-white rounded-2xl font-black shadow-lg disabled:opacity-50">
                {loading ? '送出中...' : '送出'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ========================
// 設定 Modal
// ========================
const SettingsModal = ({ user, profile, setProfile, onClose, onContact }) => {
  const [newNickname, setNewNickname] = useState(profile.name || '');
  const [currentPw, setCurrentPw]     = useState('');
  const [newPw, setNewPw]             = useState('');
  const [nickMsg, setNickMsg]         = useState('');
  const [pwMsg, setPwMsg]             = useState('');
  const [avatarLoading, setAvatarLoading] = useState(false);
  const avatarRef = useRef(null);

  const handleNickname = async () => {
    if (!newNickname.trim()) return;
    const trimmed = newNickname.trim();
    // 更新個人資料
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data'), { name: trimmed });
    setProfile(prev => ({ ...prev, name: trimmed }));
    // 同步更新該用戶所有發布物品的 userName
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'items'), where('userId', '==', user.uid));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach(d => batch.update(d.ref, { userName: trimmed }));
      await batch.commit();
    }
    setNickMsg('暱稱已更新！'); setTimeout(() => setNickMsg(''), 3000);
  };

  const handlePassword = async () => {
    if (!currentPw || !newPw) { setPwMsg('請填寫目前密碼與新密碼'); return; }
    if (newPw.length < 6)     { setPwMsg('新密碼至少需要 6 個字元'); return; }
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPw);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPw);
      setPwMsg('密碼已更新！'); setCurrentPw(''); setNewPw('');
    } catch (err) {
      setPwMsg(err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential' ? '目前密碼錯誤' : '更新失敗，請稍後再試');
    }
    setTimeout(() => setPwMsg(''), 3000);
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setAvatarLoading(true);
    try {
      const url = await uploadImage(file);
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data'), { avatarUrl: url });
      setProfile(prev => ({ ...prev, avatarUrl: url }));
    } catch { /* keep existing */ }
    setAvatarLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-stone-900/70 backdrop-blur-md z-[300] flex items-center justify-center p-6 overflow-y-auto">
      <div className="bg-white w-full max-w-md rounded-[3rem] p-10 shadow-2xl space-y-8 my-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-2xl font-black text-stone-800">個人設定</h3>
          <button onClick={onClose} className="text-stone-300 hover:text-stone-600"><X size={24} /></button>
        </div>

        {/* 頭像 */}
        <div className="space-y-3">
          <p className="text-xs font-black text-stone-400 uppercase tracking-widest">頭像</p>
          <div className="flex items-center gap-5">
            <div className="relative w-20 h-20 rounded-3xl overflow-hidden bg-stone-100 border-2 border-stone-200 shrink-0">
              <img src={profile.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${user.uid}`}
                className="w-full h-full object-cover" alt="avatar" />
              {avatarLoading && <div className="absolute inset-0 bg-white/70 flex items-center justify-center"><div className="w-5 h-5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" /></div>}
            </div>
            <div>
              <input ref={avatarRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              <button onClick={() => avatarRef.current?.click()}
                className="flex items-center gap-2 px-5 py-3 bg-stone-100 text-stone-600 rounded-2xl font-black text-sm hover:bg-stone-200 transition-all">
                <Camera size={16} /> 更換頭像
              </button>
              <p className="text-[10px] text-stone-300 mt-1 font-bold">需設定 Cloudinary 才能上傳</p>
            </div>
          </div>
        </div>

        <div className="border-t border-stone-100" />

        {/* 暱稱 */}
        <div className="space-y-3">
          <p className="text-xs font-black text-stone-400 uppercase tracking-widest">修改暱稱</p>
          <input value={newNickname} onChange={e => setNewNickname(e.target.value)}
            className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-bold text-sm" />
          <button onClick={handleNickname} className="w-full py-4 bg-emerald-700 text-white rounded-2xl font-black shadow-lg">儲存暱稱</button>
          {nickMsg && <p className="text-emerald-600 text-sm font-bold text-center">{nickMsg}</p>}
        </div>

        <div className="border-t border-stone-100" />

        {/* 密碼 */}
        <div className="space-y-3">
          <p className="text-xs font-black text-stone-400 uppercase tracking-widest">修改密碼</p>
          <input type="password" placeholder="目前密碼" value={currentPw} onChange={e => setCurrentPw(e.target.value)}
            className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-bold text-sm" />
          <input type="password" placeholder="新密碼（至少 6 個字元）" value={newPw} onChange={e => setNewPw(e.target.value)}
            className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-bold text-sm" />
          <button onClick={handlePassword} className="w-full py-4 bg-stone-800 text-white rounded-2xl font-black shadow-lg">更新密碼</button>
          {pwMsg && <p className={`text-sm font-bold text-center ${pwMsg.includes('已更新') ? 'text-emerald-600' : 'text-red-500'}`}>{pwMsg}</p>}
        </div>

        <div className="border-t border-stone-100" />

        {/* 聯絡管理員 */}
        <button onClick={onContact}
          className="w-full flex items-center justify-between p-5 bg-stone-50 rounded-2xl hover:bg-stone-100 transition-all">
          <div className="flex items-center gap-3">
            <Mail size={20} className="text-emerald-600" />
            <span className="font-black text-stone-700">聯絡管理員</span>
          </div>
          <ChevronRight size={18} className="text-stone-300" />
        </button>
      </div>
    </div>
  );
};

// ========================
// 主 App
// ========================
const App = () => {
  const [user, setUser]           = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile]     = useState({ points: 0, name: '', rating: 0, dealCount: 0, reviews: [], isCharity: false });
  const [view, setView]           = useState('home');
  const [items, setItems]         = useState([]);
  const [userItems, setUserItems] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [selectedItem, setSelectedItem] = useState(null);
  const [showChat, setShowChat]   = useState(false);
  const [messages, setMessages]   = useState([]);
  const [newMessage, setNewMessage] = useState('');

  // 篩選 & 排序
  const [filterType, setFilterType]     = useState('all');
  const [filterCat, setFilterCat]       = useState('全部');
  const [filterRegion, setFilterRegion] = useState('全台灣');
  const [sortOrder, setSortOrder]       = useState('newest');
  const [searchQuery, setSearchQuery]   = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  // 個人頁面篩選
  const [profileTab, setProfileTab]   = useState('all');
  const [profileSort, setProfileSort] = useState('newest');

  // 評價
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingValue, setRatingValue]         = useState(5);
  const [ratingComment, setRatingComment]     = useState('');
  const [tempGiftAmount, setTempGiftAmount]   = useState(0);

  // 留言
  const [publicComments, setPublicComments] = useState([]);
  const [newComment, setNewComment]         = useState('');

  // 設定 & 聯絡
  const [showSettings, setShowSettings] = useState(false);
  const [showContact, setShowContact]   = useState(false);

  // 發布表單
  const [publishType, setPublishType]       = useState('give');
  const [isCharityItem, setIsCharityItem]   = useState(false);
  const [imageFile, setImageFile]           = useState(null);
  const [imagePreview, setImagePreview]     = useState(null);
  const [uploading, setUploading]           = useState(false);
  const fileInputRef    = useRef(null);
  const editFileRef     = useRef(null);

  // 編輯功能
  const [showEdit, setShowEdit]         = useState(false);
  const [editData, setEditData]         = useState({});
  const [editImageFile, setEditImageFile]     = useState(null);
  const [editImagePreview, setEditImagePreview] = useState(null);
  const [editUploading, setEditUploading]     = useState(false);

  // 回答留言
  const [replyingToId, setReplyingToId] = useState(null);
  const [replyText, setReplyText]       = useState('');

  // 管理後台
  const [adminTab, setAdminTab]         = useState('messages');
  const [adminMsgs, setAdminMsgs]       = useState([]);
  const [adminAllItems, setAdminAllItems] = useState([]);
  const [adminUsers, setAdminUsers]     = useState([]);
  const [adminSearch, setAdminSearch]   = useState('');

  const today = new Date().toDateString();

  // Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u && u.emailVerified) {
        setUser(u);
        const ref  = doc(db, 'artifacts', appId, 'users', u.uid, 'profile', 'data');
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          const p = { points: 500, name: `用戶_${u.uid.slice(0, 4)}`, bio: '', rating: 0, dealCount: 0, reviews: [], isCharity: false, orgName: '', email: u.email };
          await setDoc(ref, p); setProfile(p);
        } else { setProfile(snap.data()); }
      } else { setUser(null); }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // 所有物品
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'items'), snap => {
      setItems(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
    return () => unsub();
  }, [user]);

  // 我的物品
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'items'), where('userId', '==', user.uid));
    const unsub = onSnapshot(q, snap => {
      setUserItems(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [user]);

  // 留言 & 對話
  useEffect(() => {
    if (!selectedItem || !user) return;
    const unSubC = onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', 'items', selectedItem.id, 'comments'),
      snap => setPublicComments(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.time - b.time))
    );
    if (showChat) {
      const chatId = [user.uid, selectedItem.userId].sort().join('_');
      const unSubM = onSnapshot(
        collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatId, 'messages'),
        snap => setMessages(snap.docs.map(d => d.data()).sort((a, b) => a.time - b.time))
      );
      return () => { unSubC(); unSubM(); };
    }
    return () => unSubC();
  }, [selectedItem, showChat, user]);

  // 管理後台資料
  useEffect(() => {
    if (!profile?.isAdmin || view !== 'admin') return;
    const u1 = onSnapshot(collection(db, 'artifacts', appId, 'adminMessages'),
      s => setAdminMsgs(s.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.time?.seconds || 0) - (a.time?.seconds || 0))));
    const u2 = onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'items'),
      s => setAdminAllItems(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    const u3 = onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'usersList'),
      s => setAdminUsers(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    return () => { u1(); u2(); u3(); };
  }, [profile?.isAdmin, view]);

  // 篩選 + 排序（首頁）
  const applySort = (arr, order) =>
    [...arr].sort((a, b) => {
      if (a.isCharity && !b.isCharity) return -1;
      if (!a.isCharity && b.isCharity) return 1;
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      const ta = a.createdAt?.seconds || 0, tb = b.createdAt?.seconds || 0;
      return order === 'newest' ? tb - ta : ta - tb;
    });

  const filteredItems = applySort(
    items.filter(item => {
      if (item.status === 'removed') return false;
      if (!isCharityGiveVisible(item, profile.isCharity)) return false; // 72小時公益限制
      if (filterType === 'charity') return item.isCharity === true;
      if (filterType !== 'all' && item.type !== filterType) return false;
      const matchCat    = filterCat === '全部' || item.category === filterCat;
      const matchRegion = filterRegion === '全台灣' || item.region === filterRegion;
      const matchSearch = item.title.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchRegion && matchSearch;
    }),
    sortOrder
  );

  // 篩選（個人頁我的發布）
  const filteredUserItems = applySort(
    userItems.filter(item => {
      if (profileTab === 'all') return true;
      return item.type === profileTab;
    }),
    profileSort
  );

  // 圖片選擇
  const handleImageSelect = (e) => {
    const file = e.target.files[0]; if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  // 發布
  const handlePublish = async (e) => {
    e.preventDefault();
    const form     = e.target;
    const isPinned = form.isPinned?.checked || false;
    if (isPinned && profile.points < 200) return alert('點數不足！置頂需要 200 pt');
    setUploading(true);
    let imageUrl;
    try { imageUrl = await uploadImage(imageFile); }
    catch { imageUrl = `https://picsum.photos/seed/${Math.random()}/600/400`; }
    setUploading(false);

    // isCharity 邏輯：give+勾選公益 OR wish+公益帳號
    const itemIsCharity = (publishType === 'give' && isCharityItem) ||
                          (publishType === 'wish' && profile.isCharity);

    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'items'), {
      title: form.title.value, type: publishType,
      category: form.category.value, region: form.region.value,
      desc: form.desc.value, userId: user.uid,
      userName: profile.isCharity ? (profile.orgName || profile.name) : profile.name,
      isCharity: itemIsCharity, status: 'active', isPinned,
      charityOptIn: form.charity?.checked || false,
      createdAt: serverTimestamp(), image: imageUrl
    });
    if (isPinned) {
      await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data'), { points: increment(-200) });
      setProfile(prev => ({ ...prev, points: prev.points - 200 }));
    }
    setPublishType('give'); setIsCharityItem(false);
    setImageFile(null); setImagePreview(null);
    setView('home');
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim()) return;
    const chatId = [user.uid, selectedItem.userId].sort().join('_');
    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'chats', chatId, 'messages'), {
      text: newMessage, senderId: user.uid, senderName: profile.name, time: Date.now()
    });
    setNewMessage('');
  };

  const handlePostComment = async () => {
    if (!newComment.trim()) return;
    await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'items', selectedItem.id, 'comments'), {
      text: newComment, userName: profile.name, userId: user.uid, time: Date.now()
    });
    setNewComment('');
  };

  const handleReply = async (commentId) => {
    if (!replyText.trim()) return;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'items', selectedItem.id, 'comments', commentId), {
      reply: replyText.trim(), replyTime: Date.now(), replyBy: profile.name
    });
    setReplyText(''); setReplyingToId(null);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    setEditUploading(true);
    let imageUrl = editData.image;
    if (editImageFile) {
      try { imageUrl = await uploadImage(editImageFile); }
      catch { /* 保留原圖 */ }
    }
    setEditUploading(false);
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'items', selectedItem.id), {
      title:    form.title.value,
      desc:     form.desc.value,
      category: form.category.value,
      region:   form.region.value,
      image:    imageUrl,
      // createdAt 不更新，保留原始發布時間
    });
    setSelectedItem(prev => ({ ...prev, title: form.title.value, desc: form.desc.value, category: form.category.value, region: form.region.value, image: imageUrl }));
    setShowEdit(false); setEditImageFile(null); setEditImagePreview(null);
  };

  const handleCheckIn = async () => {
    if (profile.lastCheckIn === today) return;
    await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data'), { points: increment(50), lastCheckIn: today });
    setProfile(prev => ({ ...prev, points: prev.points + 50, lastCheckIn: today }));
    alert('簽到成功！獲得 50 pt');
  };

  const startCompletion = (amount) => { setTempGiftAmount(amount); setShowRatingModal(true); };

  const submitRatingAndComplete = async () => {
    if (profile.points < tempGiftAmount) return alert('點數不足！');
    const itemRef  = doc(db, 'artifacts', appId, 'public', 'data', 'items', selectedItem.id);
    const giverRef = doc(db, 'artifacts', appId, 'users', selectedItem.userId, 'profile', 'data');
    const myRef    = doc(db, 'artifacts', appId, 'users', user.uid, 'profile', 'data');
    const rev = { fromName: profile.name, fromId: user.uid, rating: ratingValue, comment: ratingComment || '非常感謝您的分享！', itemTitle: selectedItem.title, time: Date.now() };
    const giverData = (await getDoc(giverRef)).data();
    const newCount  = (giverData.dealCount || 0) + 1;
    const newAvg    = ((giverData.rating * (giverData.dealCount || 0)) + ratingValue) / newCount;
    await updateDoc(giverRef, { points: increment(tempGiftAmount + (selectedItem.isCharity ? 20 : 10)), dealCount: newCount, rating: Number(newAvg.toFixed(1)), reviews: arrayUnion(rev) });
    await updateDoc(itemRef, { status: 'completed' });
    if (tempGiftAmount > 0) { await updateDoc(myRef, { points: increment(-tempGiftAmount) }); setProfile(prev => ({ ...prev, points: prev.points - tempGiftAmount })); }
    setShowRatingModal(false); setSelectedItem(null); alert('結案成功！');
  };

  const avatarSrc = (uid, url) => url || `https://api.dicebear.com/7.x/avataaars/svg?seed=${uid}`;
  const checkedInToday = profile.lastCheckIn === today;

  if (!authReady) return <div className="h-screen flex items-center justify-center text-emerald-500 bg-white animate-pulse font-black">載入中...</div>;
  if (!user)      return <AuthPage />;
  if (loading)    return <div className="h-screen flex items-center justify-center text-rose-500 bg-white animate-pulse font-black">正在載入...</div>;

  // ---- 共用的 Tab 列 ----
  const TypeTabBar = ({ current, onChange, showCharity = true }) => (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {TYPE_TABS.filter(t => showCharity || t.val !== 'charity').map(tab => (
        <button key={tab.val} onClick={() => onChange(tab.val)}
          className={`px-5 py-2.5 rounded-full text-xs font-black transition-all whitespace-nowrap border-2
            ${tab.special
              ? current === tab.val
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-600 border-emerald-400 hover:bg-emerald-50'
              : current === tab.val
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-white text-stone-400 border-stone-100 hover:bg-stone-50'
            }`}>
          {tab.label}
        </button>
      ))}
    </div>
  );

  // ---- 共用的物品卡片 ----
  const ItemCard = ({ item }) => {
    const label = typeLabel(item.type, item.isCharity);
    return (
      <div onClick={() => setSelectedItem(item)}
        className={`group bg-white rounded-[2.5rem] overflow-hidden border cursor-pointer transition-all hover:shadow-2xl hover:-translate-y-1
          ${item.status === 'completed' ? 'opacity-40 grayscale'
          : item.isCharity ? 'border-rose-200 ring-4 ring-rose-50 shadow-xl'
          : item.isPinned  ? 'border-emerald-100 ring-2 ring-emerald-50'
          : 'border-stone-100'}`}>
        <div className="relative h-52">
          <img src={item.image} className="w-full h-full object-cover" alt="item" />
          <div className="absolute top-4 left-4 flex gap-2 flex-wrap">
            <span className={`px-3 py-1 rounded-xl text-[10px] font-black text-white shadow-lg ${label.color}`}>{label.text}</span>
            {label.extra && <span className={`px-3 py-1 rounded-xl text-[10px] font-black text-white shadow-lg ${label.extra.color}`}>{label.extra.text}</span>}
            <span className="bg-stone-900/60 backdrop-blur-md text-white px-3 py-1 rounded-xl text-[10px] font-black flex items-center gap-1">
              <MapPin size={10} /> {item.region}
            </span>
          </div>
          {item.status === 'completed' && (
            <div className="absolute inset-0 bg-black/20 flex items-center justify-center font-black text-white text-base tracking-widest">已完成</div>
          )}
        </div>
        <div className="p-5">
          <h3 className={`font-bold text-lg mb-2 truncate ${item.isCharity ? 'text-rose-700' : item.type === 'wish' ? 'text-blue-700' : 'group-hover:text-emerald-700'}`}>{item.title}</h3>
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
              <img src={avatarSrc(item.userId, null)} className="w-7 h-7 rounded-full" alt="u" />
              <span className="text-xs font-black text-stone-400">{item.userName}</span>
              {item.isCharity && <CheckCircle size={11} className="text-emerald-500" />}
            </div>
            {item.isCharity ? <Heart size={16} className="text-rose-400" fill="currentColor" />
              : item.type === 'wish' ? <Sparkles size={15} className="text-blue-400" />
              : item.isPinned ? <TrendingUp size={15} className="text-emerald-500" /> : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 font-sans pb-28">

      {showSettings && (
        <SettingsModal user={user} profile={profile} setProfile={setProfile}
          onClose={() => setShowSettings(false)}
          onContact={() => { setShowSettings(false); setShowContact(true); }} />
      )}
      {showContact && (
        <ContactModal user={user} profile={profile} onClose={() => setShowContact(false)} />
      )}

      {/* 頂部導覽 */}
      <nav className="bg-white/95 backdrop-blur-md border-b border-stone-200 sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 font-black text-emerald-800 text-xl cursor-pointer"
            onClick={() => { setView('home'); setSelectedItem(null); }}>
            <RefreshCw size={24} className="text-emerald-500" />
            <span>循環生活</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="bg-emerald-50 text-emerald-700 px-4 py-1.5 rounded-full text-xs font-black">{profile.points} pt</div>
            <div className="relative group">
              <button onClick={handleCheckIn}
                className={`p-2 rounded-full transition-all ${checkedInToday ? 'text-stone-200 cursor-default' : 'text-amber-500 bg-amber-50 hover:bg-amber-100'}`}>
                <Coins size={22} />
              </button>
              <div className="absolute top-full right-0 mt-2 bg-stone-800 text-white text-xs font-bold px-3 py-1.5 rounded-xl whitespace-nowrap opacity-0 group-hover:opacity-100 transition-all pointer-events-none z-50 shadow-lg">
                {checkedInToday ? '今天已簽到過囉 ✓' : '簽到領取 50 pt'}
              </div>
            </div>
            {profile.isAdmin && (
              <button onClick={() => { setView('admin'); setSelectedItem(null); }}
                className={`p-2 rounded-full transition-all ${view === 'admin' ? 'text-emerald-700 bg-emerald-100' : 'text-stone-300 hover:text-emerald-600'}`}
                title="管理後台">
                <ShieldCheck size={22} />
              </button>
            )}
            <button onClick={() => signOut(auth)} className="text-stone-300 hover:text-red-400 text-xs font-bold transition-all">登出</button>
          </div>
        </div>

        {/* 首頁搜尋列 */}
        {view === 'home' && (
          <div className="bg-white border-t border-stone-100 px-6 py-4">
            <div className="max-w-4xl mx-auto flex flex-col gap-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input type="text" placeholder="搜尋物品..." value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 bg-stone-50 rounded-2xl text-sm border-none outline-none" />
                </div>
                <button onClick={() => setIsFilterOpen(!isFilterOpen)}
                  className={`p-3 rounded-2xl border transition-all ${isFilterOpen ? 'bg-emerald-800 text-white' : 'bg-white text-stone-600'}`}>
                  <Filter size={18} />
                </button>
              </div>

              {/* 進階篩選面板 */}
              {isFilterOpen && (
                <div className="flex flex-wrap gap-3">
                  <div className="relative">
                    <select value={filterRegion} onChange={e => setFilterRegion(e.target.value)}
                      className="appearance-none bg-stone-100 px-4 py-2.5 rounded-xl text-xs font-black text-stone-500 border-none outline-none pr-8">
                      {REGIONS.map(r => <option key={r}>{r}</option>)}
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                  </div>
                  <div className="relative">
                    <select value={filterCat} onChange={e => setFilterCat(e.target.value)}
                      className="appearance-none bg-stone-100 px-4 py-2.5 rounded-xl text-xs font-black text-stone-500 border-none outline-none pr-8">
                      {ITEM_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                  </div>
                  <div className="relative">
                    <select value={sortOrder} onChange={e => setSortOrder(e.target.value)}
                      className="appearance-none bg-stone-100 px-4 py-2.5 rounded-xl text-xs font-black text-stone-500 border-none outline-none pr-8">
                      <option value="newest">最新發布</option>
                      <option value="oldest">最舊發布</option>
                    </select>
                    <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                  </div>
                </div>
              )}

              {/* 類型 Tabs（公益專區在最右側，綠色外框）*/}
              <TypeTabBar current={filterType} onChange={setFilterType} showCharity={true} />
            </div>
          </div>
        )}
      </nav>

      {/* 主內容 */}
      <main className="max-w-4xl mx-auto p-6">

        {/* 首頁 */}
        {view === 'home' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {filteredItems.length === 0 && (
              <div className="col-span-2 text-center py-20 text-stone-300 font-bold">
                目前沒有符合的物品
              </div>
            )}
            {filteredItems.map(item => <ItemCard key={item.id} item={item} />)}
          </div>
        )}

        {/* 發布頁面 */}
        {view === 'publish' && (
          <form onSubmit={handlePublish} className="bg-white rounded-[3rem] p-10 border border-stone-100 shadow-2xl max-w-xl mx-auto">
            <div className="flex items-center justify-between mb-8">
              <h2 className="text-2xl font-black text-stone-800">發布物品</h2>
              <button type="button" onClick={() => { setView('home'); setImageFile(null); setImagePreview(null); setPublishType('give'); setIsCharityItem(false); }}
                className="flex items-center gap-1 text-stone-400 hover:text-stone-700 font-black text-sm">
                <X size={18} /> 取消
              </button>
            </div>
            <div className="space-y-5">
              {/* 類型 */}
              <div className="flex p-1.5 bg-stone-100 rounded-2xl">
                {[['give', '我想給予', 'text-emerald-700'], ['exchange', '我想交換', 'text-purple-700'], ['wish', '我想許願', 'text-blue-700']].map(([val, label, col]) => (
                  <button key={val} type="button" onClick={() => { setPublishType(val); if (val !== 'give') setIsCharityItem(false); }}
                    className={`flex-1 text-center py-3 rounded-xl font-black text-sm transition-all ${publishType === val ? `bg-white ${col} shadow-sm` : 'text-stone-400'}`}>
                    {label}
                  </button>
                ))}
              </div>

              {/* 公益選項（給予才顯示）*/}
              {publishType === 'give' && (
                <label className="flex items-center gap-4 p-5 bg-rose-50 rounded-2xl cursor-pointer border-2 border-transparent hover:border-rose-200 transition-all">
                  <input type="checkbox" checked={isCharityItem} onChange={e => setIsCharityItem(e.target.checked)} className="w-5 h-5 accent-rose-600" />
                  <div>
                    <p className="text-sm font-black text-rose-800">優先提供給公益 / 社福單位</p>
                    <p className="text-[10px] text-rose-400">將列入「公益專區」，優先媒合認證公益帳號</p>
                  </div>
                </label>
              )}

              {/* 分類 & 地區 */}
              <div className="grid grid-cols-2 gap-4">
                <select name="category" className="w-full p-5 bg-stone-50 rounded-2xl outline-none font-black text-sm border-none appearance-none">
                  {PUBLISH_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
                <select name="region" className="w-full p-5 bg-stone-50 rounded-2xl outline-none font-black text-sm border-none appearance-none">
                  {REGIONS.map(r => <option key={r}>{r}</option>)}
                </select>
              </div>

              <input name="title" required placeholder={publishType === 'wish' ? '你想要什麼？' : publishType === 'give' ? '物品名稱...' : '想用什麼交換？'}
                className="w-full p-6 bg-stone-50 rounded-2xl outline-none font-black border-none text-lg" />
              <textarea name="desc" required placeholder="詳細描述..."
                className="w-full p-6 bg-stone-50 rounded-2xl outline-none h-36 font-medium border-none resize-none" />

              {/* 照片 */}
              <div className="space-y-2">
                <p className="text-xs font-black text-stone-400 uppercase tracking-widest">上傳照片</p>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" />
                {imagePreview ? (
                  <div className="relative rounded-3xl overflow-hidden h-44">
                    <img src={imagePreview} className="w-full h-full object-cover" alt="preview" />
                    <button type="button" onClick={() => { setImageFile(null); setImagePreview(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                      className="absolute top-3 right-3 bg-black/40 text-white p-2 rounded-full hover:bg-black/60">
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => fileInputRef.current?.click()}
                    className="w-full h-32 border-2 border-dashed border-stone-200 rounded-3xl flex flex-col items-center justify-center gap-2 text-stone-300 hover:text-stone-500 hover:border-stone-300 transition-all">
                    <ImageIcon size={28} />
                    <span className="text-xs font-bold">點擊選擇照片</span>
                  </button>
                )}
              </div>

              {/* 置頂（非許願）*/}
              {publishType !== 'wish' && (
                <label className="flex items-center gap-4 p-5 bg-emerald-50 rounded-2xl cursor-pointer border-2 border-transparent hover:border-emerald-200">
                  <input type="checkbox" name="isPinned" className="w-5 h-5 accent-emerald-600" />
                  <div>
                    <p className="text-sm font-black text-emerald-800">使用點數置頂（200 pt）</p>
                    <p className="text-[10px] text-emerald-600/70">獲取 24 小時黃金曝光</p>
                  </div>
                </label>
              )}

              {/* 社福轉發（給予 & 交換，不含許願）*/}
              {publishType !== 'wish' && (
                <label className="flex items-center gap-4 p-5 bg-stone-50 rounded-2xl cursor-pointer">
                  <input type="checkbox" name="charity" className="w-5 h-5 accent-rose-600" />
                  <div>
                    <p className="text-sm font-black text-stone-700">逾期未送出，同意轉給社福單位</p>
                    <p className="text-[10px] text-stone-400">30 天內若無人領取，平台協助轉介公益</p>
                  </div>
                </label>
              )}

              <button type="submit" disabled={uploading}
                className={`w-full py-6 rounded-[2rem] font-black text-xl shadow-2xl active:scale-95 transition-all disabled:opacity-60
                  ${isCharityItem ? 'bg-rose-600 text-white' : publishType === 'wish' ? 'bg-blue-600 text-white' : 'bg-emerald-700 text-white'}`}>
                {uploading ? '上傳中...' : '確認上架'}
              </button>
            </div>
          </form>
        )}

        {/* 個人頁面 */}
        {view === 'profile' && (
          <div className="max-w-2xl mx-auto space-y-8">
            {/* 資料卡 */}
            <div className="bg-white rounded-[3.5rem] p-12 border border-stone-100 shadow-sm flex flex-col items-center text-center relative">
              <button onClick={() => setShowSettings(true)} className="absolute top-8 right-8 text-stone-300 hover:text-emerald-500"><Settings size={24} /></button>
              <div className="w-28 h-28 rounded-[2.5rem] mb-6 border-4 border-white shadow-2xl relative overflow-hidden bg-emerald-50">
                <img src={avatarSrc(user?.uid, profile.avatarUrl)} className="w-full h-full object-cover" alt="me" />
                {profile.isCharity
                  ? <div className="absolute -bottom-2 -right-2 bg-emerald-500 text-white p-2 rounded-full shadow-lg border-2 border-white"><ShieldCheck size={20} /></div>
                  : profile.dealCount >= 5
                    ? <div className="absolute -bottom-2 -right-2 bg-amber-400 text-white p-2 rounded-full shadow-lg border-2 border-white"><Medal size={20} /></div>
                    : null}
              </div>
              <div className="flex items-center gap-2 mb-1">
                <h2 className="text-3xl font-black">{profile.name}</h2>
                {profile.isCharity && <CheckCircle className="text-emerald-500" size={24} />}
              </div>
              <p className="text-stone-400 text-sm mb-2 font-bold">{user?.email}</p>
              {profile.isCharity && <p className="text-rose-500 text-xs font-black mb-4 bg-rose-50 px-3 py-1 rounded-full">公益 / 社福單位</p>}
              <div className="grid grid-cols-3 gap-5 w-full mt-4">
                {[['信譽評分', <div className="flex items-center justify-center gap-1 text-amber-500"><Star size={13} fill="currentColor" /><span className="text-2xl font-black">{profile.rating || '－'}</span></div>],
                  ['成交次數', <p className="text-2xl font-black text-stone-700">{profile.dealCount || 0}</p>],
                  ['持有點數', <p className="text-2xl font-black text-rose-600">{profile.points}</p>]
                ].map(([label, val]) => (
                  <div key={label} className="bg-stone-50 rounded-3xl p-5 border border-stone-100">
                    <p className="text-[10px] font-black text-stone-400 uppercase tracking-widest mb-2">{label}</p>
                    {val}
                  </div>
                ))}
              </div>
            </div>

            {/* 我的發布 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between ml-1">
                <h3 className="font-black text-stone-800 flex items-center gap-2 text-xl">
                  <Package size={22} className="text-stone-300" /> 我的發布（{filteredUserItems.length}）
                </h3>
                <div className="relative">
                  <select value={profileSort} onChange={e => setProfileSort(e.target.value)}
                    className="appearance-none bg-stone-100 pl-3 pr-8 py-2 rounded-xl text-xs font-black text-stone-500 border-none outline-none">
                    <option value="newest">最新</option>
                    <option value="oldest">最舊</option>
                  </select>
                  <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" />
                </div>
              </div>

              {/* 類型 tabs（不含公益專區）*/}
              <TypeTabBar current={profileTab} onChange={setProfileTab} showCharity={false} />

              {filteredUserItems.length === 0 ? (
                <div className="bg-white p-12 rounded-[3rem] text-center border-2 border-dashed border-stone-100 text-stone-300 font-bold">尚無發布</div>
              ) : (
                <div className="space-y-3">
                  {filteredUserItems.map(item => {
                    const label = typeLabel(item.type, item.isCharity);
                    return (
                      <div key={item.id} onClick={() => setSelectedItem(item)}
                        className="bg-white p-5 rounded-3xl border border-stone-100 shadow-sm flex items-center gap-4 cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all">
                        <img src={item.image} className="w-14 h-14 rounded-2xl object-cover shrink-0" alt="item" />
                        <div className="flex-1 min-w-0">
                          <p className="font-black text-stone-800 truncate">{item.title}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black text-white ${label.color}`}>{label.text}</span>
                            {label.extra && <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black text-white ${label.extra.color}`}>{label.extra.text}</span>}
                            <span className={`text-[10px] font-black ${
                              item.status === 'completed' ? 'text-stone-300'
                              : item.status === 'removed'  ? 'text-red-300'
                              : 'text-emerald-600'}`}>
                              {item.status === 'completed' ? '已完成' : item.status === 'removed' ? '已下架' : '刊登中'}
                            </span>
                          </div>
                        </div>
                        <ChevronRight size={18} className="text-stone-300 shrink-0" />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 評價 */}
            <div className="space-y-4">
              <h3 className="font-black text-stone-800 ml-1 flex items-center gap-2 text-xl">
                <MessageSquare size={22} className="text-stone-300" /> 我的評價
              </h3>
              {(!profile.reviews || profile.reviews.length === 0) ? (
                <div className="bg-white p-12 rounded-[3rem] text-center border-2 border-dashed border-stone-100 text-stone-300 font-bold">尚無評價</div>
              ) : profile.reviews.map((rev, idx) => (
                <div key={idx} className="bg-white p-8 rounded-[2.5rem] border border-stone-100 shadow-sm flex gap-5">
                  <img src={avatarSrc(rev.fromId, null)} className="w-11 h-11 rounded-2xl shrink-0" alt="r" />
                  <div className="flex-1">
                    <div className="flex justify-between items-center mb-2">
                      <div>
                        <p className="text-sm font-black text-stone-800">{rev.fromName}</p>
                        <p className="text-[10px] text-stone-400">物品：{rev.itemTitle}</p>
                      </div>
                      <div className="flex text-amber-400">
                        {Array.from({ length: 5 }).map((_, i) => <Star key={i} size={12} fill={i < rev.rating ? 'currentColor' : 'none'} className={i < rev.rating ? '' : 'text-stone-100'} />)}
                      </div>
                    </div>
                    <p className="text-stone-600 text-sm font-medium italic">「{rev.comment}」</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* 管理後台 */}
        {view === 'admin' && profile.isAdmin && (
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="flex items-center gap-3 mb-2">
              <ShieldCheck size={28} className="text-emerald-600" />
              <h2 className="text-2xl font-black text-stone-800">管理後台</h2>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 bg-stone-100 p-1.5 rounded-2xl">
              {[['messages','📨 留言訊息'], ['items','📦 物品管理'], ['users','👥 帳號管理']].map(([val, label]) => (
                <button key={val} onClick={() => setAdminTab(val)}
                  className={`flex-1 py-3 rounded-xl font-black text-sm transition-all relative
                    ${adminTab === val ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-400 hover:text-stone-600'}`}>
                  {label}
                  {val === 'messages' && adminMsgs.filter(m => !m.read).length > 0 && (
                    <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center font-black">
                      {adminMsgs.filter(m => !m.read).length}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* 留言訊息 */}
            {adminTab === 'messages' && (
              <div className="space-y-3">
                {adminMsgs.length === 0 && (
                  <div className="text-center py-16 text-stone-300 font-bold bg-white rounded-3xl border-2 border-dashed border-stone-100">尚無用戶訊息</div>
                )}
                {adminMsgs.map(msg => (
                  <div key={msg.id} className={`bg-white rounded-3xl p-6 border transition-all ${msg.read ? 'border-stone-100 opacity-60' : 'border-emerald-200 shadow-lg ring-2 ring-emerald-50'}`}>
                    <div className="flex justify-between items-start mb-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          {!msg.read && <span className="w-2 h-2 bg-red-500 rounded-full inline-block" />}
                          <p className="font-black text-stone-800">{msg.fromName}</p>
                        </div>
                        <p className="text-xs text-stone-400 font-bold">{msg.fromEmail}</p>
                        <p className="text-[10px] text-stone-300 font-bold mt-0.5">
                          {msg.time ? new Date(msg.time.seconds * 1000).toLocaleString('zh-TW') : ''}
                        </p>
                      </div>
                      {!msg.read ? (
                        <button onClick={async () => {
                            await updateDoc(doc(db, 'artifacts', appId, 'adminMessages', msg.id), { read: true });
                          }}
                          className="px-4 py-2 bg-emerald-50 text-emerald-700 rounded-xl text-xs font-black hover:bg-emerald-100 transition-all">
                          標為已讀
                        </button>
                      ) : (
                        <span className="text-[11px] text-stone-300 font-black">✓ 已讀</span>
                      )}
                    </div>
                    <p className="text-sm text-stone-600 font-medium bg-stone-50 p-4 rounded-2xl leading-relaxed">{msg.message}</p>
                    <div className="mt-3 flex justify-end">
                      <button onClick={async () => {
                          if (!window.confirm('確定刪除此訊息？')) return;
                          await deleteDoc(doc(db, 'artifacts', appId, 'adminMessages', msg.id));
                        }}
                        className="text-[11px] text-stone-300 hover:text-red-400 font-black transition-all">
                        刪除訊息
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 物品管理 */}
            {adminTab === 'items' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input value={adminSearch} onChange={e => setAdminSearch(e.target.value)}
                    placeholder="搜尋物品標題或發布者..."
                    className="w-full pl-11 pr-4 py-4 bg-white rounded-2xl border border-stone-100 outline-none text-sm font-bold" />
                </div>
                <p className="text-xs text-stone-400 font-bold ml-1">共 {adminAllItems.length} 件物品</p>
                {adminAllItems
                  .filter(it => {
                    const q = adminSearch.toLowerCase();
                    return it.title?.toLowerCase().includes(q) || it.userName?.toLowerCase().includes(q);
                  })
                  .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
                  .map(item => {
                    const label = typeLabel(item.type, item.isCharity);
                    return (
                      <div key={item.id} className={`bg-white rounded-2xl p-4 border flex items-center gap-3 transition-all
                        ${item.status === 'removed' ? 'border-red-100 opacity-60' : 'border-stone-100 hover:shadow-sm'}`}>
                        <img src={item.image} className="w-14 h-14 rounded-2xl object-cover shrink-0" alt="item" />
                        <div className="flex-1 min-w-0">
                          <p className="font-black text-stone-800 truncate text-sm">{item.title}</p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black text-white ${label.color}`}>{label.text}</span>
                            <span className="text-[10px] text-stone-400 font-bold">{item.userName}</span>
                            <span className={`text-[10px] font-black ${item.status === 'active' ? 'text-emerald-500' : item.status === 'removed' ? 'text-red-400' : 'text-stone-300'}`}>
                              {item.status === 'active' ? '● 刊登中' : item.status === 'removed' ? '● 已下架' : '● 已完成'}
                            </span>
                          </div>
                          <p className="text-[10px] text-stone-300 font-bold mt-0.5">
                            {item.region} ／ {item.createdAt ? new Date(item.createdAt.seconds * 1000).toLocaleDateString('zh-TW') : ''}
                          </p>
                        </div>
                        <div className="flex flex-col gap-1.5 shrink-0">
                          {item.status === 'active' && (
                            <button onClick={async () => {
                                if (!window.confirm(`確定下架「${item.title}」？`)) return;
                                await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'items', item.id), { status: 'removed' });
                              }}
                              className="px-3 py-1.5 bg-orange-50 text-orange-500 rounded-xl text-[11px] font-black hover:bg-orange-100 transition-all">
                              下架
                            </button>
                          )}
                          {item.status === 'removed' && (
                            <button onClick={async () => {
                                await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'items', item.id), { status: 'active' });
                              }}
                              className="px-3 py-1.5 bg-emerald-50 text-emerald-600 rounded-xl text-[11px] font-black hover:bg-emerald-100 transition-all">
                              恢復
                            </button>
                          )}
                          <button onClick={async () => {
                              if (!window.confirm(`永久刪除「${item.title}」？此操作無法還原！`)) return;
                              await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'items', item.id));
                            }}
                            className="px-3 py-1.5 bg-stone-100 text-stone-400 rounded-xl text-[11px] font-black hover:bg-red-50 hover:text-red-400 transition-all">
                            永久刪除
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* 帳號管理 */}
            {adminTab === 'users' && (
              <div className="space-y-3">
                {adminUsers.length === 0 && (
                  <div className="text-center py-16 bg-white rounded-3xl border-2 border-dashed border-stone-100 space-y-2">
                    <p className="text-stone-300 font-bold">尚無用戶資料</p>
                    <p className="text-xs text-stone-200 font-bold">新用戶註冊後將自動出現在此</p>
                  </div>
                )}
                <p className="text-xs text-stone-400 font-bold ml-1">共 {adminUsers.length} 位用戶</p>
                {adminUsers
                  .sort((a, b) => (b.joinedAt?.seconds || 0) - (a.joinedAt?.seconds || 0))
                  .map(u => (
                    <div key={u.id} className={`bg-white rounded-2xl p-5 border transition-all
                      ${u.suspended ? 'border-red-200 bg-red-50/30' : 'border-stone-100 hover:shadow-sm'}`}>
                      <div className="flex items-center gap-4">
                        <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${u.id}`}
                          className="w-12 h-12 rounded-2xl shrink-0 bg-stone-100" alt="avatar" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-0.5">
                            <p className="font-black text-stone-800">{u.name}</p>
                            {u.isCharity && <span className="bg-emerald-100 text-emerald-700 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1"><CheckCircle size={9} /> 公益認證</span>}
                            {u.suspended && <span className="bg-red-100 text-red-600 text-[10px] font-black px-2 py-0.5 rounded-full">已停用</span>}
                          </div>
                          <p className="text-xs text-stone-400 font-bold">{u.email}</p>
                          <p className="text-[10px] text-stone-300 font-bold mt-0.5">
                            加入：{u.joinedAt ? new Date(u.joinedAt.seconds * 1000).toLocaleDateString('zh-TW') : '－'}
                          </p>
                        </div>
                        <div className="flex flex-col gap-2 shrink-0">
                          <button onClick={async () => {
                              const newVal = !u.isCharity;
                              await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'usersList', u.id), { isCharity: newVal });
                              try { await updateDoc(doc(db, 'artifacts', appId, 'users', u.id, 'profile', 'data'), { isCharity: newVal }); } catch {}
                            }}
                            className={`px-3 py-2 rounded-xl text-[11px] font-black transition-all
                              ${u.isCharity
                                ? 'bg-emerald-100 text-emerald-700 hover:bg-red-50 hover:text-red-500'
                                : 'bg-stone-100 text-stone-500 hover:bg-emerald-50 hover:text-emerald-700'}`}>
                            {u.isCharity ? '取消公益' : '認證公益'}
                          </button>
                          <button onClick={async () => {
                              const newVal = !u.suspended;
                              if (newVal && !window.confirm(`確定停用「${u.name}」的帳號？`)) return;
                              await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'usersList', u.id), { suspended: newVal });
                            }}
                            className={`px-3 py-2 rounded-xl text-[11px] font-black transition-all
                              ${u.suspended
                                ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                                : 'bg-red-50 text-red-400 hover:bg-red-100'}`}>
                            {u.suspended ? '解除停用' : '停用帳號'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                <div className="bg-stone-50 rounded-2xl p-4 border border-stone-100 mt-2">
                  <p className="text-[11px] text-stone-400 font-bold text-center">
                    💡 如需永久刪除帳號，請至 Firebase Console → Authentication → 找到該 Email → 刪除用戶
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

      </main>

      {/* 物品詳情 */}
      {selectedItem && (
        <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-md z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-lg rounded-t-[3.5rem] sm:rounded-[3.5rem] overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
            <div className="relative h-64 shrink-0">
              <img src={selectedItem.image} className="w-full h-full object-cover" alt="detail" />
              <button onClick={() => { setSelectedItem(null); setShowChat(false); }} className="absolute top-6 right-6 bg-black/20 backdrop-blur-md text-white p-3 rounded-full hover:bg-black/40">
                <X size={20} />
              </button>
            </div>
            <div className="p-8 overflow-y-auto flex-1">
              <div className="flex gap-2 mb-4 flex-wrap">
                {(() => { const l = typeLabel(selectedItem.type, selectedItem.isCharity); return <><span className={`px-3 py-1 rounded-xl text-[10px] font-black text-white ${l.color}`}>{l.text}</span>{l.extra && <span className={`px-3 py-1 rounded-xl text-[10px] font-black text-white ${l.extra.color}`}>{l.extra.text}</span>}</>; })()}
                <span className="bg-stone-100 text-stone-500 px-3 py-1 rounded-xl text-[10px] font-black">{selectedItem.category}</span>
                <span className="bg-emerald-50 text-emerald-600 px-3 py-1 rounded-xl text-[10px] font-black flex items-center gap-1"><MapPin size={11} />{selectedItem.region}</span>
              </div>
              <h2 className={`text-2xl font-black mb-4 ${selectedItem.isCharity ? 'text-rose-700' : selectedItem.type === 'wish' ? 'text-blue-700' : 'text-stone-800'}`}>{selectedItem.title}</h2>
              <div className={`p-5 rounded-[2rem] border-l-8 mb-6 ${selectedItem.isCharity ? 'bg-rose-50 border-rose-500' : selectedItem.type === 'wish' ? 'bg-blue-50 border-blue-400' : 'bg-stone-50 border-emerald-500'}`}>
                <p className="text-stone-600 font-bold text-sm">「{selectedItem.desc}」</p>
              </div>

              <div className="flex items-center justify-between p-5 rounded-[2rem] mb-6 bg-stone-50 border border-stone-100">
                <div className="flex items-center gap-3">
                  <img src={avatarSrc(selectedItem.userId, null)} className="w-12 h-12 rounded-2xl" alt="u" />
                  <div className="flex items-center gap-1">
                    <p className="font-black text-stone-800">{selectedItem.userName}</p>
                    {selectedItem.isCharity && <CheckCircle size={14} className="text-emerald-500" />}
                  </div>
                </div>
                {user?.uid !== selectedItem.userId && (
                  <button onClick={() => setShowChat(!showChat)}
                    className={`p-4 text-white rounded-2xl shadow-lg ${selectedItem.isCharity ? 'bg-rose-600' : 'bg-emerald-700'}`}>
                    <MessageCircle size={20} />
                  </button>
                )}
              </div>

              {/* 私訊 */}
              {showChat && user?.uid !== selectedItem.userId && (
                <div className="mb-6 bg-stone-50 rounded-3xl p-5 space-y-3">
                  <h4 className="font-black text-stone-500 text-xs uppercase tracking-widest">私訊對話</h4>
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {messages.map((msg, i) => (
                      <div key={i} className={`flex ${msg.senderId === user.uid ? 'justify-end' : 'justify-start'}`}>
                        <div className={`px-4 py-2 rounded-2xl text-sm font-bold max-w-[70%] ${msg.senderId === user.uid ? 'bg-emerald-700 text-white' : 'bg-white text-stone-700 border border-stone-100'}`}>{msg.text}</div>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input value={newMessage} onChange={e => setNewMessage(e.target.value)} onKeyPress={e => e.key === 'Enter' && handleSendMessage()} placeholder="輸入訊息..."
                      className="flex-1 bg-white px-4 py-3 rounded-2xl outline-none text-sm font-bold border border-stone-100" />
                    <button onClick={handleSendMessage} className="w-10 h-10 bg-emerald-700 text-white rounded-2xl flex items-center justify-center shrink-0"><Send size={16} /></button>
                  </div>
                </div>
              )}

              {/* 發布者：編輯 + 忍痛下架 */}
              {user?.uid === selectedItem.userId && selectedItem.status === 'active' && (
                <div className="mb-6 p-5 rounded-3xl border-2 border-dashed border-stone-200 bg-stone-50">
                  <div className="flex gap-3 justify-center">
                    <button
                      onClick={() => { setEditData(selectedItem); setEditImagePreview(selectedItem.image); setShowEdit(true); }}
                      className="px-6 py-3 bg-emerald-50 border-2 border-emerald-200 text-emerald-600 rounded-2xl font-black text-sm hover:bg-emerald-100 transition-all">
                      ✏️ 編輯內容
                    </button>
                    <button
                      onClick={async () => {
                        if (!window.confirm('確定要下架這個物品嗎？下架後將不再顯示給其他用戶，但仍可在「我的發布」中查看。')) return;
                        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'items', selectedItem.id), { status: 'removed' });
                        setSelectedItem(null);
                      }}
                      className="px-6 py-3 bg-white border-2 border-stone-200 text-stone-400 rounded-2xl font-black text-sm hover:border-red-300 hover:text-red-400 transition-all">
                      忍痛下架
                    </button>
                  </div>
                  <p className="text-[10px] text-stone-300 font-bold mt-2 text-center">修改內容不影響原始發布時間</p>
                </div>
              )}

              {/* 結案 */}
              {user?.uid !== selectedItem.userId && selectedItem.status === 'active' && selectedItem.type !== 'wish' && (
                <div className={`p-7 rounded-[2.5rem] border-4 border-dashed text-center mb-6 ${selectedItem.isCharity ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}`}>
                  {selectedItem.isCharity ? <HandHeart size={36} className="mx-auto text-emerald-500 mb-3" /> : <Award size={36} className="mx-auto text-amber-400 mb-3" />}
                  <h4 className="text-base font-black mb-1">{selectedItem.isCharity ? '您能提供這項資源嗎？' : '已成功領取物品？'}</h4>
                  <p className="text-xs text-stone-400 mb-5 font-bold">完成後請給予對方評價，建立善循環。</p>
                  <div className="grid grid-cols-4 gap-3">
                    {[0, 10, 50, 100].map(p => (
                      <button key={p} onClick={() => startCompletion(p)} className="py-4 bg-white border-2 border-stone-100 rounded-2xl text-xs font-black text-stone-700 hover:bg-stone-800 hover:text-white transition-all">
                        {p === 0 ? '完成' : `+${p} pt`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 留言 */}
              <div className="space-y-4 pt-5 border-t-2 border-stone-100">
                <h4 className="font-black text-stone-700 flex items-center gap-2 text-sm"><MessageSquare size={18} className="text-stone-200" />公開問答（{publicComments.length}）</h4>
                {publicComments.map((c, i) => (
                  <div key={c.id || i} className="space-y-2">
                    {/* 原始留言 */}
                    <div className="flex gap-3">
                      <img src={avatarSrc(c.userId, null)} className="w-8 h-8 rounded-xl shrink-0" alt="u" />
                      <div className="bg-stone-50 p-4 rounded-2xl flex-1 border border-stone-100">
                        <div className="flex justify-between items-start">
                          <p className="text-[10px] font-black text-emerald-800 mb-1">{c.userName}</p>
                          {/* 發布者才能看到「回答」按鈕 */}
                          {user?.uid === selectedItem.userId && !c.reply && (
                            <button onClick={() => { setReplyingToId(c.id); setReplyText(''); }}
                              className="text-[10px] font-black text-emerald-600 hover:text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg transition-all">
                              回答
                            </button>
                          )}
                        </div>
                        <p className="text-xs font-bold text-stone-600 italic">{c.text}</p>
                      </div>
                    </div>
                    {/* 已有回答 */}
                    {c.reply && (
                      <div className="flex gap-3 pl-8">
                        <img src={avatarSrc(selectedItem.userId, null)} className="w-7 h-7 rounded-xl shrink-0 ring-2 ring-emerald-200" alt="owner" />
                        <div className="bg-emerald-50 p-3 rounded-2xl flex-1 border border-emerald-100">
                          <p className="text-[10px] font-black text-emerald-700 mb-1">↩ {c.replyBy}（發布者）</p>
                          <p className="text-xs font-bold text-emerald-800">{c.reply}</p>
                        </div>
                      </div>
                    )}
                    {/* 回答輸入框 */}
                    {replyingToId === c.id && (
                      <div className="flex gap-2 pl-8">
                        <input value={replyText} onChange={e => setReplyText(e.target.value)}
                          onKeyPress={e => e.key === 'Enter' && handleReply(c.id)}
                          placeholder="回答這個問題..."
                          className="flex-1 bg-emerald-50 px-4 py-2 rounded-2xl outline-none text-sm font-bold border border-emerald-200" />
                        <button onClick={() => handleReply(c.id)} className="w-9 h-9 bg-emerald-700 text-white rounded-xl flex items-center justify-center shrink-0"><Send size={14} /></button>
                        <button onClick={() => setReplyingToId(null)} className="w-9 h-9 bg-stone-100 text-stone-400 rounded-xl flex items-center justify-center shrink-0"><X size={14} /></button>
                      </div>
                    )}
                  </div>
                ))}
                <div className="flex gap-2 bg-stone-100 p-3 rounded-3xl">
                  <input value={newComment} onChange={e => setNewComment(e.target.value)} onKeyPress={e => e.key === 'Enter' && handlePostComment()} placeholder="問問細節..."
                    className="flex-1 bg-transparent px-4 py-2 outline-none text-sm font-bold" />
                  <button onClick={handlePostComment} className="w-10 h-10 bg-emerald-700 text-white rounded-2xl flex items-center justify-center shrink-0"><Send size={16} /></button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 評價 */}
      {showRatingModal && (
        <div className="fixed inset-0 bg-stone-900/80 backdrop-blur-xl z-[200] flex items-center justify-center p-6">
          <div className="bg-white w-full max-w-md rounded-[3.5rem] p-10 shadow-2xl space-y-6 text-center">
            <div className={`w-16 h-16 rounded-[2rem] flex items-center justify-center mx-auto ${selectedItem?.isCharity ? 'bg-emerald-100 text-emerald-500' : 'bg-amber-100 text-amber-500'}`}>
              {selectedItem?.isCharity ? <HandHeart size={36} /> : <Award size={36} />}
            </div>
            <div>
              <h3 className="text-2xl font-black text-stone-800 mb-1">給對方評價</h3>
              <p className="text-sm font-bold text-stone-400">感謝您的參與！</p>
            </div>
            <div className="flex justify-center gap-3">
              {[1,2,3,4,5].map(s => (
                <button key={s} onClick={() => setRatingValue(s)} className="hover:scale-110 transition-all">
                  <Star size={40} fill={s <= ratingValue ? '#f59e0b' : 'none'} className={s <= ratingValue ? 'text-amber-500' : 'text-stone-200'} />
                </button>
              ))}
            </div>
            <textarea value={ratingComment} onChange={e => setRatingComment(e.target.value)} placeholder="留下一句話..."
              className="w-full p-5 bg-stone-50 rounded-2xl text-sm font-bold border-none outline-none h-28 resize-none" />
            <div className="flex gap-3">
              <button onClick={() => setShowRatingModal(false)} className="flex-1 py-4 bg-stone-100 text-stone-400 rounded-2xl font-black">取消</button>
              <button onClick={submitRatingAndComplete} className={`flex-1 py-4 text-white rounded-2xl font-black shadow-xl ${selectedItem?.isCharity ? 'bg-rose-600' : 'bg-emerald-700'}`}>確認結案</button>
            </div>
          </div>
        </div>
      )}

      {/* 編輯物品 Modal */}
      {showEdit && (
        <div className="fixed inset-0 bg-stone-900/70 backdrop-blur-md z-[250] flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleEditSubmit} className="bg-white w-full max-w-md rounded-[3rem] p-10 shadow-2xl space-y-5 my-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-2xl font-black text-stone-800">編輯物品</h3>
              <button type="button" onClick={() => { setShowEdit(false); setEditImageFile(null); setEditImagePreview(null); }}
                className="text-stone-300 hover:text-stone-600"><X size={24} /></button>
            </div>
            <p className="text-[11px] text-stone-400 font-bold -mt-2">修改內容不影響原始發布時間</p>

            {/* 標題 */}
            <input name="title" required defaultValue={editData.title}
              placeholder="物品名稱..."
              className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-black text-sm" />

            {/* 描述 */}
            <textarea name="desc" required defaultValue={editData.desc}
              placeholder="詳細描述..."
              className="w-full p-5 bg-stone-50 rounded-2xl outline-none border-none font-medium h-32 resize-none text-sm" />

            {/* 分類 & 地區 */}
            <div className="grid grid-cols-2 gap-4">
              <select name="category" defaultValue={editData.category}
                className="w-full p-5 bg-stone-50 rounded-2xl outline-none font-black text-sm border-none appearance-none">
                {PUBLISH_CATEGORIES.map(c => <option key={c}>{c}</option>)}
              </select>
              <select name="region" defaultValue={editData.region}
                className="w-full p-5 bg-stone-50 rounded-2xl outline-none font-black text-sm border-none appearance-none">
                {REGIONS.filter(r => r !== '全台灣').map(r => <option key={r}>{r}</option>)}
              </select>
            </div>

            {/* 圖片 */}
            <div className="space-y-2">
              <p className="text-xs font-black text-stone-400 uppercase tracking-widest">更換照片（選填）</p>
              <input ref={editFileRef} type="file" accept="image/*" className="hidden"
                onChange={e => {
                  const f = e.target.files[0]; if (!f) return;
                  setEditImageFile(f);
                  setEditImagePreview(URL.createObjectURL(f));
                }} />
              {editImagePreview ? (
                <div className="relative rounded-3xl overflow-hidden h-44">
                  <img src={editImagePreview} className="w-full h-full object-cover" alt="preview" />
                  <button type="button"
                    onClick={() => { setEditImageFile(null); setEditImagePreview(editData.image); if (editFileRef.current) editFileRef.current.value = ''; }}
                    className="absolute top-3 right-3 bg-black/40 text-white p-2 rounded-full hover:bg-black/60">
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => editFileRef.current?.click()}
                  className="w-full h-28 border-2 border-dashed border-stone-200 rounded-3xl flex flex-col items-center justify-center gap-2 text-stone-300 hover:text-stone-500 hover:border-stone-300 transition-all">
                  <ImageIcon size={24} />
                  <span className="text-xs font-bold">點擊更換照片</span>
                </button>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={() => { setShowEdit(false); setEditImageFile(null); setEditImagePreview(null); }}
                className="flex-1 py-4 bg-stone-100 text-stone-400 rounded-2xl font-black">取消</button>
              <button type="submit" disabled={editUploading}
                className="flex-1 py-4 bg-emerald-700 text-white rounded-2xl font-black shadow-lg disabled:opacity-50">
                {editUploading ? '上傳中...' : '儲存修改'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 底部導覽 */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-stone-100 px-12 py-6 z-[60] rounded-t-[2.5rem]">
        <div className="max-w-md mx-auto flex justify-between items-center">
          <button onClick={() => { setView('home'); setSelectedItem(null); }} className={`transition-all ${view === 'home' ? 'text-emerald-800 scale-125' : 'text-stone-200'}`}>
            <Package size={28} />
          </button>
          <button onClick={() => { setView('publish'); setPublishType('give'); setIsCharityItem(false); setImageFile(null); setImagePreview(null); }}
            className="bg-emerald-800 text-white p-5 rounded-[2rem] -mt-20 shadow-2xl border-[6px] border-white active:scale-90 hover:scale-105 transition-all">
            <PlusCircle size={32} />
          </button>
          <button onClick={() => setView('profile')} className={`transition-all ${view === 'profile' ? 'text-emerald-800 scale-125' : 'text-stone-200'}`}>
            <User size={28} />
          </button>
        </div>
      </nav>
    </div>
  );
};

export default App;
