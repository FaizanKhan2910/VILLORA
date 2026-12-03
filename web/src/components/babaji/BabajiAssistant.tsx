import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Menu,
  Mic,
  MicOff,
  Send,
  ShoppingBasket,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../../data/i18n';
import { ApiError } from '../../lib/api';
import {
  confirmBabajiCartItem,
  sendBabajiText,
  sendBabajiVoice,
  type BabajiCartItem,
  type BabajiDemandResponse,
  type BabajiEnrichedMatch,
  type BabajiLanguage,
  type BabajiProductCard,
  type BabajiShoppingContext,
} from '../../lib/babajiApi';
import { setPostAuthRedirect } from '../../lib/onboardingApi';
import { fetchWallet } from '../../lib/walletApi';
import { useBabajiVoice } from '../../hooks/useBabajiVoice';
import { BabajiAvatar3D, type BabajiAvatarState } from './BabajiAvatar3D';
import '../../styles/babaji.css';

export type BabajiUiState =
  | 'IDLE'
  | 'LISTENING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'SEARCHING_PRODUCTS'
  | 'PRODUCTS_FOUND'
  | 'ADDING_TO_CART'
  | 'ACTION_SUCCESS'
  | 'ACTION_FAILED'
  | 'MIC_DENIED'
  | 'NETWORK_UNAVAILABLE'
  | 'BACKEND_UNAVAILABLE';

interface ChatMessage {
  id: string;
  sender: 'user' | 'babaji';
  text: string;
  lang: BabajiLanguage;
  timestamp: string;
}

export interface BabajiAssistantProps {
  appLang: AppLanguage;
  routeName: string;
  villageName?: string | null;
  currentProduct?: BabajiShoppingContext['current_product'];
  currentCategory?: string | null;
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
}

function toBabajiLang(lang: AppLanguage): BabajiLanguage {
  if (lang === 'kn' || lang === 'hi') return lang;
  return 'en';
}

const GREETINGS: Record<BabajiLanguage, string> = {
  en: 'Namaste! Tap the mic and speak — I will automatically send when you pause. Try "5 kg rice" or "What is in my cart?"',
  kn: 'ನಮಸ್ಕಾರ! ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ — ನೀವು ನಿಲ್ಲಿಸಿದ ತಕ್ಷಣ ನಾನು ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತೇನೆ. "5 ಕೆಜಿ ಅಕ್ಕಿ" ಎಂದು ಹೇಳಿ ನೋಡಿ.',
  hi: 'नमस्ते! माइक दबाएं और बोलें — आपके रुकते ही मैं अपने आप सुनकर जवाब दूँगा। बोलें "5 किलो चावल चाहिए"।',
};

const LAUNCHER_LABELS: Record<BabajiLanguage, { title: string; sub: string }> = {
  en: { title: 'Ask Babaji', sub: 'Voice Companion' },
  kn: { title: 'ಬಾಬಾಜಿ ಕೇಳಿ', sub: 'ಧ್ವನಿ ಸಹಾಯಕ' },
  hi: { title: 'बाबाजी से पूछें', sub: 'वॉइस साथी' },
};

const STATE_LABELS: Record<BabajiUiState, string> = {
  IDLE: 'Ready to help',
  LISTENING: 'Listening… pause to send',
  PROCESSING: 'Understanding your voice…',
  SPEAKING: 'Babaji is speaking…',
  SEARCHING_PRODUCTS: 'Searching village catalogue…',
  PRODUCTS_FOUND: 'Found matching products',
  ADDING_TO_CART: 'Checking wallet & joining pool…',
  ACTION_SUCCESS: 'Updated successfully',
  ACTION_FAILED: 'Could not complete action',
  MIC_DENIED: 'Microphone access denied',
  NETWORK_UNAVAILABLE: 'No internet connection',
  BACKEND_UNAVAILABLE: 'Villora server unavailable',
};

const QUICK_PROMPTS: Record<BabajiLanguage, string[]> = {
  en: ['5 kg rice', '5 kg ragi', '2 L sunflower oil', 'What is in my cart?'],
  kn: ['5 ಕೆಜಿ ಅಕ್ಕಿ', '5 ಕೆಜಿ ರಾಗಿ', '2 ಲೀ ಎಣ್ಣೆ', 'ಕಾರ್ಟ್‌ನಲ್ಲಿ ಏನಿದೆ?'],
  hi: ['5 किलो चावल', '5 किलो रागी', '2 लीटर तेल', 'कार्ट में क्या है?'],
};

function mapUiToAvatarState(ui: BabajiUiState, isSpeaking: boolean): BabajiAvatarState {
  if (isSpeaking || ui === 'SPEAKING') return 'SPEAKING';
  if (ui === 'LISTENING') return 'LISTENING';
  if (ui === 'PROCESSING' || ui === 'SEARCHING_PRODUCTS' || ui === 'ADDING_TO_CART') return 'PROCESSING';
  if (ui === 'ACTION_FAILED' || ui === 'MIC_DENIED' || ui === 'NETWORK_UNAVAILABLE' || ui === 'BACKEND_UNAVAILABLE') {
    return 'ERROR';
  }
  return 'IDLE';
}

export function BabajiAssistant({
  appLang,
  routeName,
  villageName,
  currentProduct,
  currentCategory,
  isAuthenticated,
  onNavigate,
}: BabajiAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [lang, setLang] = useState<BabajiLanguage>(() => toBabajiLang(appLang));
  const [uiState, setUiState] = useState<BabajiUiState>('IDLE');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [needsWalletTopup, setNeedsWalletTopup] = useState(false);
  const [hasNotification, setHasNotification] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [isStreamVisible, setIsStreamVisible] = useState(true);
  const [isControlsOpen, setIsControlsOpen] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [streamingWordCount, setStreamingWordCount] = useState<number>(0);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      sender: 'babaji',
      text: GREETINGS[toBabajiLang(appLang)],
      lang: toBabajiLang(appLang),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const [textInput, setTextInput] = useState('');
  const [matches, setMatches] = useState<BabajiEnrichedMatch[]>([]);
  const [selectedBrands, setSelectedBrands] = useState<Record<string, BabajiProductCard>>({});
  const [selectedQtys, setSelectedQtys] = useState<Record<string, number>>({});
  const [cartItems, setCartItems] = useState<BabajiCartItem[]>([]);
  const [awaitingOrderConfirm, setAwaitingOrderConfirm] = useState(false);
  const [lastDiscussedProduct, setLastDiscussedProduct] = useState<{
    product_id?: string | number;
    name_en: string;
    brand?: string;
  } | null>(null);

  const {
    isRecording,
    isSpeaking,
    amplitudeRef,
    startRecording,
    stopRecording,
    speak,
    stopSpeaking,
  } = useBabajiVoice();

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLang(toBabajiLang(appLang));
  }, [appLang]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages, matches, cartItems]);

  useEffect(() => {
    if (isOpen && isAuthenticated) {
      fetchWallet()
        .then((res) => setWalletBalance(res.wallet.available_balance))
        .catch(() => {});
    }
  }, [isOpen, isAuthenticated]);

  useEffect(() => {
    if (isSpeaking && uiState !== 'SPEAKING') {
      setUiState('SPEAKING');
    } else if (!isSpeaking && uiState === 'SPEAKING') {
      setUiState(matches.length > 0 ? 'PRODUCTS_FOUND' : 'IDLE');
    }
  }, [isSpeaking, matches.length, uiState]);

  const appendMessage = useCallback((sender: 'user' | 'babaji', text: string, msgLang: BabajiLanguage) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMessages((prev) => [
      ...prev,
      {
        id,
        sender,
        text,
        lang: msgLang,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setIsStreamVisible(true);
    if (sender === 'babaji') {
      setStreamingMsgId(id);
      setStreamingWordCount(1);
    }
  }, []);

  // Word-by-word ChatGPT-style streaming for the latest Babaji reply
  useEffect(() => {
    if (!streamingMsgId) return;
    const msg = messages.find((m) => m.id === streamingMsgId);
    if (!msg) return;
    const totalWords = msg.text.split(/\s+/).length;
    if (streamingWordCount >= totalWords) {
      setStreamingMsgId(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setStreamingWordCount((c) => c + 1);
    }, 36);
    return () => window.clearTimeout(timer);
  }, [messages, streamingMsgId, streamingWordCount]);

  const shoppingContext: BabajiShoppingContext = useMemo(
    () => ({
      route_name: routeName,
      village: villageName || 'Chinnapura',
      current_product: currentProduct ?? null,
      current_category: currentCategory ?? null,
      last_discussed_product: lastDiscussedProduct,
      cart_items: cartItems.map((c) => ({
        product_id: c.product_id,
        name_en: c.name_en,
        brand: c.brand,
        qty: c.qty,
        unit: c.unit,
        unit_price: c.unit_price,
      })),
    }),
    [cartItems, currentCategory, currentProduct, lastDiscussedProduct, routeName, villageName]
  );

  const handleBackendError = useCallback(
    (err: unknown) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setUiState('NETWORK_UNAVAILABLE');
        const msg =
          lang === 'kn'
            ? 'ಇಂಟರ್ನೆಟ್ ಸಂಪರ್ಕವಿಲ್ಲ. ದಯವಿಟ್ಟು ನೆಟ್‌ವರ್ಕ್ ಪರಿಶೀಲಿಸಿ.'
            : lang === 'hi'
              ? 'इंटरनेट कनेक्शन नहीं है। कृपया नेटवर्क जांचें।'
              : 'No internet connection. Please check your network and try again.';
        setStatusError(msg);
        void speak(msg, lang);
        return;
      }
      const isApi = err instanceof ApiError;
      if (isApi && (err.status === 0 || err.status >= 500)) {
        setUiState('BACKEND_UNAVAILABLE');
        const msg =
          lang === 'kn'
            ? 'ವಿಲ್ಲೋರಾ ಸರ್ವರ್ ಸದ್ಯಕ್ಕೆ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಪ್ರಯತ್ನಿಸಿ.'
            : lang === 'hi'
              ? 'विलोरा सर्वर अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद प्रयास करें।'
              : 'Villora server is currently unreachable. Please ensure the backend is running on port 8000.';
        setStatusError(msg);
        void speak(msg, lang);
        return;
      }
      setUiState('ACTION_FAILED');
      const fallbackMsg = err instanceof Error ? err.message : 'Something went wrong.';
      setStatusError(fallbackMsg);
      void speak(fallbackMsg, lang);
    },
    [lang, speak]
  );

  const handleConfirmAllCart = useCallback(
    async (itemsOverride?: BabajiCartItem[]) => {
      const targetItems = itemsOverride ?? cartItems;
      const pending = targetItems.filter((item) => !item.confirmed);
      if (pending.length === 0) return;

      if (!isAuthenticated) {
        setUiState('ACTION_FAILED');
        const authMsg =
          lang === 'kn'
            ? 'ಆರ್ಡರ್ ದೃಢೀಕರಿಸಲು ದಯವಿಟ್ಟು ಮೊದಲು ಫೋನ್ ಸಂಖ್ಯೆ ಮತ್ತು OTP ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
            : lang === 'hi'
              ? 'ऑर्डर पक्का करने के लिए कृपया पहले अपने फोन नंबर और OTP से साइन इन करें।'
              : 'Please sign in with your phone number & OTP first — I will take you right back here after login.';
        setStatusError(authMsg);
        appendMessage('babaji', authMsg, lang);
        void speak(authMsg, lang);
        return;
      }

      setUiState('ADDING_TO_CART');
      setStatusError(null);
      setStatusSuccess(null);
      setNeedsWalletTopup(false);

      // Always verify wallet balance is above the required hold amount
      const requiredHold = pending.reduce((sum, item) => sum + item.qty * item.shop_price, 0);
      try {
        const walletRes = await fetchWallet();
        const available = walletRes.wallet.available_balance;
        setWalletBalance(available);

        if (available < requiredHold) {
          setUiState('ACTION_FAILED');
          setNeedsWalletTopup(true);
          const lowBalMsg =
            lang === 'kn'
              ? `ನಿಮ್ಮ ವಾಲೆಟ್ ಬ್ಯಾಲೆನ್ಸ್ ₹${available.toFixed(0)} ಮಾತ್ರ ಇದೆ, ಆದರೆ ಈ ಆರ್ಡರ್‌ಗೆ ₹${requiredHold.toFixed(0)} ಬೇಕು. ದಯವಿಟ್ಟು ಮೊದಲು ವಾಲೆಟ್ ಟಾಪ್-ಅಪ್ ಮಾಡಿ.`
              : lang === 'hi'
                ? `आपके वॉलेट में केवल ₹${available.toFixed(0)} हैं, जबकि इस ऑर्डर के लिए ₹${requiredHold.toFixed(0)} चाहिए। कृपया पहले वॉलेट में पैसे जोड़ें।`
                : `Your wallet balance is ₹${available.toFixed(0)}, which is below the ₹${requiredHold.toFixed(0)} needed for this order. Please top up your wallet first.`;
          setStatusError(lowBalMsg);
          appendMessage('babaji', lowBalMsg, lang);
          void speak(lowBalMsg, lang);
          return;
        }
      } catch {
        // If wallet fetch fails due to auth/server, let confirmBabajiCartItem report exact backend error
      }

      try {
        const updated = [...targetItems];
        for (let i = 0; i < updated.length; i += 1) {
          const item = updated[i];
          if (item.confirmed) continue;
          const res = await confirmBabajiCartItem(item);
          updated[i] = {
            ...item,
            confirmed: true,
            order_id: res.order_id,
          };
        }
        setCartItems(updated);
        setAwaitingOrderConfirm(false);
        fetchWallet()
          .then((r) => setWalletBalance(r.wallet.available_balance))
          .catch(() => {});

        setUiState('ACTION_SUCCESS');
        const okMsg =
          lang === 'kn'
            ? `${pending.length} ವಸ್ತುಗಳನ್ನು ವಿಲ್ಲೋರಾ ಪೂಲ್‌ನಲ್ಲಿ ದೃಢೀಕರಿಸಲಾಗಿದೆ!`
            : lang === 'hi'
              ? `${pending.length} आइटम विलोरा पूल में पक्के कर दिए गए हैं!`
              : `Confirmed ${pending.length} item(s) in your Villora community pool!`;
        setStatusSuccess(okMsg);
        appendMessage('babaji', okMsg, lang);
        void speak(okMsg, lang);
      } catch (err) {
        setAwaitingOrderConfirm(false);
        handleBackendError(err);
      }
    },
    [appendMessage, cartItems, handleBackendError, isAuthenticated, lang, speak]
  );

  const applyDemandResponse = useCallback(
    (res: BabajiDemandResponse, shouldSpeak: boolean) => {
      const replyLang = res.detected_language || lang;
      setLang(replyLang);

      if (res.transcript_or_caption && res.source === 'voice') {
        appendMessage('user', res.transcript_or_caption, replyLang);
      }

      if (res.intent === 'clear_cart') {
        setCartItems((prev) => prev.filter((item) => item.confirmed));
        setAwaitingOrderConfirm(false);
      } else if (res.intent === 'remove_item' && res.remove_product_ids.length > 0) {
        const toRemove = new Set(res.remove_product_ids);
        setCartItems((prev) => prev.filter((item) => item.confirmed || !toRemove.has(item.product_id)));
      } else if (res.intent === 'confirm_order') {
        const pendingCount = cartItems.filter((i) => !i.confirmed).length;
        if (pendingCount > 0) {
          setAwaitingOrderConfirm(true);
          const confirmPrompt =
            replyLang === 'kn'
              ? `ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಲ್ಲಿ ${pendingCount} ವಸ್ತುಗಳಿವೆ. ದೃಢೀಕರಿಸಲು ಕೆಳಗಿನ "Confirm & Join Pool" ಒತ್ತಿರಿ.`
              : replyLang === 'hi'
                ? `आपकी टोकरी में ${pendingCount} सामान हैं। पक्का करने के लिए नीचे "Confirm & Join Pool" दबाएं।`
                : `You have ${pendingCount} item(s) ready. Tap "Confirm & Join Pool" below to place your order.`;
          appendMessage('babaji', confirmPrompt, replyLang);
          if (shouldSpeak) void speak(confirmPrompt, replyLang);
          setUiState('IDLE');
          return;
        }
      }

      if (res.matches.length > 0) {
        setMatches(res.matches);
        const topMatch = res.matches[0];
        const first = topMatch.product;
        setLastDiscussedProduct({
          product_id: first.id,
          name_en: first.name_en,
          brand: first.brand,
        });
        setSelectedBrands((prev) => {
          const next = { ...prev };
          for (const m of res.matches) {
            next[m.product.id] = m.product;
          }
          return next;
        });
        setSelectedQtys((prev) => {
          const next = { ...prev };
          for (const m of res.matches) {
            next[m.product.id] = m.requested_qty || 1;
          }
          return next;
        });
        setUiState('PRODUCTS_FOUND');
        setHasNotification(!isOpen);

        // Navigate directly to the matched product / pool page (or save redirect & guide login)
        const targetRoute = first.pool?.pool_id
          ? `/pool/${first.pool.pool_id}`
          : `/product/${first.product_group}`;
        if (isAuthenticated) {
          onNavigate(targetRoute);
        } else {
          setPostAuthRedirect(targetRoute);
          const loginGuide =
            replyLang === 'kn'
              ? `${first.name_kn || first.name_en} ನೋಡಲು ದಯವಿಟ್ಟು ಫೋನ್ ಸಂಖ್ಯೆ ಮತ್ತು OTP ಮೂಲಕ ಲಾಗಿನ್ ಆಗಿ — ಲಾಗಿನ್ ಆದ ತಕ್ಷಣ ನಾನು ನಿಮ್ಮನ್ನು ಅಲ್ಲಿಗೆ ಕರೆದೊಯ್ಯುತ್ತೇನೆ.`
              : replyLang === 'hi'
                ? `${first.name_hi || first.name_en} देखने और ऑर्डर करने के लिए कृपया फोन नंबर और OTP से लॉगिन करें — लॉगिन होते ही मैं आपको सीधे वहीं ले जाऊँगा।`
                : `To view & order ${first.name_en}, please sign in with your phone number and OTP — I will take you straight there right after login!`;
          setStatusError(loginGuide);
          appendMessage('babaji', loginGuide, replyLang);
          if (shouldSpeak) void speak(loginGuide, replyLang);
          onNavigate('/login');
          return;
        }
      } else {
        setUiState('IDLE');
      }

      if (res.reply_text) {
        appendMessage('babaji', res.reply_text, replyLang);
        if (shouldSpeak) {
          void speak(res.reply_text, replyLang);
        }
      }
    },
    [appendMessage, cartItems, isAuthenticated, isOpen, lang, onNavigate, speak]
  );

  const processVoiceBlob = useCallback(
    async (blob: Blob | null) => {
      if (!blob || blob.size < 400) {
        setUiState('IDLE');
        return;
      }
      setUiState('SEARCHING_PRODUCTS');
      try {
        const res = await sendBabajiVoice(blob, villageName || 'Chinnapura', lang, shoppingContext);
        applyDemandResponse(res, true);
      } catch (err) {
        handleBackendError(err);
      }
    },
    [applyDemandResponse, handleBackendError, lang, shoppingContext, villageName]
  );

  const handleMicToggle = async () => {
    setStatusError(null);
    setStatusSuccess(null);
    setNeedsWalletTopup(false);

    if (isRecording) {
      setUiState('PROCESSING');
      const blob = await stopRecording();
      await processVoiceBlob(blob);
      return;
    }

    const started = await startRecording((autoBlob) => {
      setUiState('PROCESSING');
      void processVoiceBlob(autoBlob);
    });
    if (!started) {
      setUiState('MIC_DENIED');
      const deniedMsg =
        lang === 'kn'
          ? 'ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಬ್ರೌಸರ್ ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಅನುಮತಿಸಿ ಅಥವಾ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ.'
          : lang === 'hi'
            ? 'माइक की अनुमति नहीं मिली। कृपया ब्राउज़र सेटिंग्स में अनुमति दें या नीचे टाइप करें।'
            : 'Microphone permission was denied. Please allow mic access or type your request below.';
      setStatusError(deniedMsg);
      appendMessage('babaji', deniedMsg, lang);
      return;
    }
    setUiState('LISTENING');
  };

  const submitTextQuery = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setStatusError(null);
    setStatusSuccess(null);
    setNeedsWalletTopup(false);
    appendMessage('user', trimmed, lang);
    setTextInput('');
    setUiState('SEARCHING_PRODUCTS');

    try {
      const res = await sendBabajiText(trimmed, villageName || 'Chinnapura', lang, shoppingContext);
      applyDemandResponse(res, true);
    } catch (err) {
      handleBackendError(err);
    }
  };

  const handleTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitTextQuery(textInput);
  };

  const handleAddDraftToCart = (match: BabajiEnrichedMatch) => {
    const activeProd = selectedBrands[match.product.id] || match.product;
    const qty = selectedQtys[match.product.id] || match.requested_qty || 1;
    const unitPrice = activeProd.pool?.current_unit_price ?? activeProd.shop_price;
    const requiredCost = qty * activeProd.shop_price;

    setStatusError(null);
    setNeedsWalletTopup(false);

    if (isAuthenticated && walletBalance !== null && walletBalance < requiredCost) {
      setUiState('ACTION_FAILED');
      setNeedsWalletTopup(true);
      const lowBalMsg =
        lang === 'kn'
          ? `ನಿಮ್ಮ ವಾಲೆಟ್ ಬ್ಯಾಲೆನ್ಸ್ ₹${walletBalance.toFixed(0)} ಮಾತ್ರ ಇದೆ. ${qty} ${activeProd.unit} ಸೇರಿಸಲು ₹${requiredCost.toFixed(0)} ಬೇಕು.`
          : lang === 'hi'
            ? `आपके वॉलेट में ₹${walletBalance.toFixed(0)} हैं। ${qty} ${activeProd.unit} जोड़ने के लिए ₹${requiredCost.toFixed(0)} चाहिए।`
            : `Your wallet balance is ₹${walletBalance.toFixed(0)}, which is below ₹${requiredCost.toFixed(0)} needed for ${qty} ${activeProd.unit}. Please top up first.`;
      setStatusError(lowBalMsg);
      appendMessage('babaji', lowBalMsg, lang);
      void speak(lowBalMsg, lang);
      return;
    }

    setCartItems((prev) => {
      const existingIdx = prev.findIndex((i) => !i.confirmed && i.product_id === activeProd.id);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          qty: next[existingIdx].qty + qty,
        };
        return next;
      }
      return [
        ...prev,
        {
          product_id: activeProd.id,
          name_en: activeProd.name_en,
          name_kn: activeProd.name_kn,
          name_hi: activeProd.name_hi,
          brand: activeProd.brand,
          unit: activeProd.unit,
          qty,
          unit_price: unitPrice,
          shop_price: activeProd.shop_price,
          pool_id: activeProd.pool?.pool_id ?? null,
          confirmed: false,
        },
      ];
    });

    setUiState('ACTION_SUCCESS');
    const addedMsg =
      lang === 'kn'
        ? `${qty} ${activeProd.unit} ${activeProd.brand} ${activeProd.name_kn || activeProd.name_en} ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಲಾಗಿದೆ. ದೃಢೀಕರಿಸಲು ಕೆಳಗೆ ಒತ್ತಿರಿ.`
        : lang === 'hi'
          ? `${qty} ${activeProd.unit} ${activeProd.brand} ${activeProd.name_hi || activeProd.name_en} टोकरी में जोड़ दिया गया है। पक्का करने के लिए नीचे दबाएं।`
          : `Added ${qty} ${activeProd.unit} of ${activeProd.brand} ${activeProd.name_en} to your cart. Tap Confirm when ready.`;
    setStatusSuccess(addedMsg);
    appendMessage('babaji', addedMsg, lang);
    void speak(addedMsg, lang);
  };

  const pendingCartItems = cartItems.filter((i) => !i.confirmed);
  const cartTotal = pendingCartItems.reduce((sum, i) => sum + i.qty * i.unit_price, 0);
  const launcherLabel = LAUNCHER_LABELS[lang];
  const avatarState = mapUiToAvatarState(uiState, isSpeaking);

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          className="babaji-launcher-btn"
          onClick={() => {
            setIsOpen(true);
            setHasNotification(false);
          }}
          aria-label={launcherLabel.title}
        >
          {/* Scalloped Emerald & Gold Cloud Backdrop */}
          <svg
            className="babaji-cloud-bg"
            viewBox="0 0 360 128"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="babajiCloudFill" cx="56%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#2E6B55" />
                <stop offset="52%" stopColor="#17382C" />
                <stop offset="100%" stopColor="#0E241C" />
              </radialGradient>
              <linearGradient id="babajiCloudGold" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#F5DDA0" />
                <stop offset="45%" stopColor="#C9A256" />
                <stop offset="75%" stopColor="#FCE7AD" />
                <stop offset="100%" stopColor="#B88E42" />
              </linearGradient>
            </defs>
            <path
              d="M72 20 C88 12 108 18 118 26 C138 6 184 5 206 28 C222 14 252 17 264 36 C288 30 318 46 318 72 C318 98 290 112 264 106 C250 116 226 116 212 106 C190 114 146 114 126 104 C110 116 84 118 68 106 C42 112 16 94 16 66 C16 38 44 20 72 20 Z"
              fill="url(#babajiCloudFill)"
              stroke="url(#babajiCloudGold)"
              strokeWidth="2.4"
            />
            <path
              d="M74 24 C89 17 107 22 117 30 C137 11 182 10 203 32 C220 19 249 22 260 40 C283 34 312 49 312 72 C312 95 286 107 261 102 C248 111 225 111 211 102 C190 109 147 109 127 100 C112 111 85 113 70 102 C45 107 21 91 21 66 C21 41 47 24 74 24 Z"
              stroke="rgba(255, 236, 184, 0.32)"
              strokeWidth="0.9"
            />
            {/* Subtle starlight dust */}
            <circle cx="158" cy="24" r="1" fill="#FBE8B6" opacity="0.7" />
            <circle cx="176" cy="19" r="0.8" fill="#FBE8B6" opacity="0.55" />
            <circle cx="235" cy="30" r="1.1" fill="#FBE8B6" opacity="0.75" />
            <circle cx="294" cy="92" r="1" fill="#FBE8B6" opacity="0.6" />
            <circle cx="268" cy="98" r="0.75" fill="#FBE8B6" opacity="0.5" />
            <circle cx="42" cy="40" r="0.9" fill="#FBE8B6" opacity="0.65" />
          </svg>

          <div className="babaji-launcher-content">
            <div className="babaji-launcher-orb-wrap">
              {/* Radial Golden Waveform Ring */}
              <svg className="babaji-orb-wave" viewBox="0 0 88 88" aria-hidden="true">
                <circle
                  cx="44"
                  cy="44"
                  r="33"
                  fill="none"
                  stroke="#F3D488"
                  strokeWidth="1.4"
                  strokeOpacity="0.85"
                />
                {Array.from({ length: 36 }).map((_, idx) => {
                  const angle = (idx / 36) * Math.PI * 2;
                  const pulse = idx % 3 === 0 ? 7.5 : idx % 2 === 0 ? 5 : 3;
                  const r1 = 33;
                  const r2 = 33 + pulse;
                  const x1 = 44 + Math.cos(angle) * r1;
                  const y1 = 44 + Math.sin(angle) * r1;
                  const x2 = 44 + Math.cos(angle) * r2;
                  const y2 = 44 + Math.sin(angle) * r2;
                  return (
                    <line
                      key={idx}
                      x1={x1.toFixed(1)}
                      y1={y1.toFixed(1)}
                      x2={x2.toFixed(1)}
                      y2={y2.toFixed(1)}
                      stroke="#FBE3A1"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>
              <div className="babaji-launcher-orb">
                <BabajiAvatar3D
                  variant="launcher"
                  avatarState={avatarState}
                  amplitudeRef={amplitudeRef}
                />
                {(hasNotification || pendingCartItems.length > 0) && (
                  <span className="babaji-launcher-badge" aria-hidden="true" />
                )}
              </div>
            </div>

            <div className="babaji-launcher-text">
              <span className="babaji-launcher-title">{launcherLabel.title}</span>
              <span className="babaji-launcher-sub">
                {pendingCartItems.length > 0
                  ? `${pendingCartItems.length} in cart`
                  : launcherLabel.sub}
              </span>
            </div>

            <div className="babaji-launcher-right" aria-hidden="true">
              <div className="babaji-launcher-mic-glow">
                <Mic size={16} />
                <Sparkles size={10} className="babaji-mic-sparkle" />
              </div>
              <svg className="babaji-mini-wave" viewBox="0 0 46 16" fill="none">
                <circle cx="3" cy="8" r="1.2" fill="#E8C678" />
                <path
                  d="M8 8 Q11 2 14 8 T20 8 T26 8 T32 8 T38 8"
                  stroke="#E8C678"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <circle cx="43" cy="8" r="1.2" fill="#E8C678" />
              </svg>
            </div>
          </div>
        </button>
      )}

      {isOpen && (
        <aside
          className="babaji-overlay-root"
          role="dialog"
          aria-label="Babaji Voice Shopping Assistant"
        >
          {/* Middle Stage: Prominent Babaji (Left) -> Magic Arc -> Compact 0% Transparent Stream (Right) */}
          <div className="babaji-stage-workspace">
            {isStreamVisible && (
              <>
                <div className="babaji-cloud-shell">
                  <div className="babaji-cloud-puffs" aria-hidden="true" />
                  <div className="babaji-cloud-inner">
                    <div className="babaji-stream-header">
                      {(currentProduct || currentCategory) ? (
                        <span style={{ fontSize: '0.7rem', color: '#203D32', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Sparkles size={11} />
                          {currentProduct ? currentProduct.name_en : currentCategory}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.72rem', color: '#203D32', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <Sparkles size={12} />
                          Babaji
                        </span>
                      )}
                      <button
                        type="button"
                        className="babaji-stream-dismiss"
                        onClick={() => setIsStreamVisible(false)}
                        aria-label="Hide Babaji stream"
                        title="Hide cloud (click Eye below to bring back)"
                      >
                        <X size={13} />
                      </button>
                    </div>

                    <div className="babaji-suggestions">
                      {QUICK_PROMPTS[lang].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          className="babaji-chip-btn"
                          onClick={() => void submitTextQuery(prompt)}
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>

                  {statusError && (
                    <div className="babaji-alert error" role="alert">
                      <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <div>{statusError}</div>
                        {!isAuthenticated && (
                          <button
                            type="button"
                            className="babaji-chip-btn"
                            style={{ marginTop: 6 }}
                            onClick={() => {
                              setIsOpen(false);
                              onNavigate('/login');
                            }}
                          >
                            Sign in to Villora
                          </button>
                        )}
                        {needsWalletTopup && (
                          <button
                            type="button"
                            className="babaji-chip-btn"
                            style={{ marginTop: 6 }}
                            onClick={() => {
                              setIsOpen(false);
                              onNavigate('/dashboard');
                            }}
                          >
                            Top up Wallet
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {statusSuccess && (
                    <div className="babaji-alert success" role="status">
                      <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{statusSuccess}</span>
                    </div>
                  )}

                  <div className="babaji-messages">
                    {messages.map((m) => {
                      const isStreamingThis = m.id === streamingMsgId;
                      const visibleText = isStreamingThis
                        ? m.text.split(/\s+/).slice(0, streamingWordCount).join(' ')
                        : m.text;
                      return (
                        <div key={m.id} className={`babaji-msg ${m.sender}`}>
                          <div>
                            {visibleText}
                            {isStreamingThis && <span className="babaji-stream-cursor" aria-hidden="true" />}
                          </div>
                          <div className="babaji-msg-meta">
                            <span>{m.timestamp}</span>
                            {m.sender === 'babaji' && (
                              <button
                                type="button"
                                className="babaji-replay-btn"
                                onClick={() => void speak(m.text, m.lang)}
                                aria-label="Listen again"
                              >
                                <Volume2 size={12} />
                                <span>Listen</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </div>

                  {matches.length > 0 && (
                    <div className="babaji-matches">
                      {matches.map((match) => {
                        const activeProd = selectedBrands[match.product.id] || match.product;
                        const activeQty = selectedQtys[match.product.id] || match.requested_qty || 1;
                        const allBrands = [match.product, ...match.other_brands];
                        const livePrice = activeProd.pool?.current_unit_price ?? activeProd.shop_price;

                        return (
                          <div key={match.product.id} className="babaji-inline-match">
                            <div className="babaji-product-head">
                              <div>
                                <div className="babaji-product-name">
                                  {lang === 'kn' && activeProd.name_kn
                                    ? activeProd.name_kn
                                    : lang === 'hi' && activeProd.name_hi
                                      ? activeProd.name_hi
                                      : activeProd.name_en}
                                </div>
                                <div className="babaji-product-brand">
                                  {activeProd.brand} • {activeProd.category}
                                  {activeProd.pool ? ` • ${activeProd.pool.households_count} families` : ''}
                                </div>
                              </div>
                              <div className="babaji-product-price">
                                <div>₹{livePrice}/{activeProd.unit}</div>
                                {activeProd.shop_price > livePrice && (
                                  <div className="babaji-product-shop">₹{activeProd.shop_price}</div>
                                )}
                              </div>
                            </div>

                            {allBrands.length > 1 && (
                              <div className="babaji-qty-row">
                                {allBrands.map((b) => (
                                  <button
                                    key={b.id}
                                    type="button"
                                    className={`babaji-chip-btn ${activeProd.id === b.id ? 'active' : ''}`}
                                    onClick={() =>
                                      setSelectedBrands((prev) => ({ ...prev, [match.product.id]: b }))
                                    }
                                  >
                                    {b.brand}
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="babaji-qty-row">
                              {match.quantity_options.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  className={`babaji-chip-btn ${activeQty === q ? 'active' : ''}`}
                                  onClick={() =>
                                    setSelectedQtys((prev) => ({ ...prev, [match.product.id]: q }))
                                  }
                                >
                                  {q} {activeProd.unit}
                                </button>
                              ))}
                            </div>

                            <div className="babaji-card-actions">
                              <button
                                type="button"
                                className="babaji-btn-primary"
                                onClick={() => handleAddDraftToCart(match)}
                              >
                                <ShoppingBasket size={14} />
                                <span>
                                  Add {activeQty} {activeProd.unit} to Cart
                                </span>
                              </button>
                              {activeProd.pool?.pool_id && (
                                <button
                                  type="button"
                                  className="babaji-btn-secondary"
                                  onClick={() => onNavigate(`/pool/${activeProd.pool!.pool_id}`)}
                                >
                                  Open Pool
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {cartItems.length > 0 && (
                    <div className="babaji-cart-inline">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <ShoppingBasket size={14} />
                          <span>Your Cart ({pendingCartItems.length} pending)</span>
                        </strong>
                        {pendingCartItems.length > 0 && (
                          <strong style={{ fontSize: '0.84rem', color: '#D6B875' }}>
                            Est. ₹{cartTotal.toFixed(2)}
                          </strong>
                        )}
                      </div>

                      {cartItems.map((item) => (
                        <div key={`${item.product_id}-${item.confirmed ? 'done' : 'draft'}`} className="babaji-cart-item">
                          <span>
                            {item.qty} {item.unit} {item.brand} {item.name_en}
                            {item.confirmed ? ' ✓ Confirmed' : ''}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span>₹{(item.qty * item.unit_price).toFixed(0)}</span>
                            {!item.confirmed && (
                              <button
                                type="button"
                                aria-label={`Remove ${item.name_en}`}
                                onClick={() =>
                                  setCartItems((prev) =>
                                    prev.filter((c) => c.confirmed || c.product_id !== item.product_id)
                                  )
                                }
                                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#D6B875' }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </span>
                        </div>
                      ))}

                      {pendingCartItems.length > 0 && (
                        <button
                          type="button"
                          className="babaji-cart-confirm-btn"
                          disabled={uiState === 'ADDING_TO_CART'}
                          onClick={() => {
                            if (!awaitingOrderConfirm) {
                              setAwaitingOrderConfirm(true);
                              return;
                            }
                            void handleConfirmAllCart();
                          }}
                        >
                          {uiState === 'ADDING_TO_CART' ? (
                            <>
                              <Loader2 size={14} className="animate-spin" />
                              <span>Joining Pool…</span>
                            </>
                          ) : awaitingOrderConfirm ? (
                            <>
                              <CheckCircle2 size={14} />
                              <span>Tap Again to Confirm ₹{cartTotal.toFixed(0)} Order</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={14} />
                              <span>Confirm & Join Pool (₹{cartTotal.toFixed(0)})</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                  </div>
                </div>

                {/* Sweeping Magical Light Arc from Babaji's Head to Cloud */}
                <svg className="babaji-magic-arc" viewBox="0 0 90 60" fill="none" aria-hidden="true">
                  <path
                    className="babaji-magic-path"
                    d="M84 48 C 66 28, 52 10, 40 22 C 32 30, 42 40, 48 30 C 54 18, 28 8, 6 20"
                    stroke="#FFF2C6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <circle cx="6" cy="20" r="3.5" fill="#FFF7DC" />
                </svg>
              </>
            )}

            {/* Prominent 3D Babaji Character on Left with Three-Bar Menu Close to Babaji */}
            <div className="babaji-character-column">
              <div className="babaji-char-controls">
                <button
                  type="button"
                  className={`babaji-menu-btn ${isControlsOpen ? 'active' : ''}`}
                  onClick={() => setIsControlsOpen((v) => !v)}
                  aria-label={isControlsOpen ? 'Hide Babaji controls' : 'Show Babaji controls'}
                  aria-expanded={isControlsOpen}
                  title="Menu (Wallet, Language, Close)"
                >
                  <Menu size={15} />
                </button>

                {isControlsOpen && (
                  <div className="babaji-controls-drawer">
                    {isAuthenticated && walletBalance !== null && (
                      <div className="babaji-wallet-pill" title="Available Wallet Balance">
                        <Wallet size={12} />
                        <span>₹{walletBalance.toFixed(0)}</span>
                      </div>
                    )}

                    <div className="babaji-lang-pills" role="group" aria-label="Language">
                      {(['en', 'kn', 'hi'] as BabajiLanguage[]).map((code) => (
                        <button
                          key={code}
                          type="button"
                          className={`babaji-lang-pill ${lang === code ? 'active' : ''}`}
                          onClick={() => setLang(code)}
                        >
                          {code === 'en' ? 'EN' : code === 'kn' ? 'ಕನ್ನಡ' : 'हिंदी'}
                        </button>
                      ))}
                    </div>

                    {isSpeaking && (
                      <button
                        type="button"
                        className="babaji-close-btn"
                        onClick={stopSpeaking}
                        aria-label="Stop speaking"
                        title="Mute Babaji"
                      >
                        <VolumeX size={14} />
                      </button>
                    )}

                    <button
                      type="button"
                      className="babaji-close-btn"
                      onClick={() => {
                        stopSpeaking();
                        setIsControlsOpen(false);
                        setIsOpen(false);
                      }}
                      aria-label="Close Babaji assistant"
                      title="Minimize"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
              </div>

              <BabajiAvatar3D
                variant="panel"
                avatarState={avatarState}
                amplitudeRef={amplitudeRef}
              />
              <div className="babaji-status-pill" aria-live="polite">
                <span
                  className={`babaji-status-dot ${
                    uiState === 'LISTENING'
                      ? 'listening'
                      : isSpeaking || uiState === 'SPEAKING'
                        ? 'speaking'
                        : uiState === 'PROCESSING' || uiState === 'SEARCHING_PRODUCTS' || uiState === 'ADDING_TO_CART'
                          ? 'processing'
                          : uiState === 'ACTION_FAILED' || uiState === 'MIC_DENIED' || uiState === 'NETWORK_UNAVAILABLE' || uiState === 'BACKEND_UNAVAILABLE'
                            ? 'error'
                            : ''
                  }`}
                />
                <span>{STATE_LABELS[uiState]}</span>
              </div>
            </div>
          </div>

          {/* Bottom Floating Pill Input Bar with Mic + Eye Toggle */}
          <div className="babaji-bottom-bar">
            <button
              type="button"
              className={`babaji-mic-btn ${isRecording ? 'recording' : ''}`}
              onClick={() => void handleMicToggle()}
              aria-label={isRecording ? 'Stop recording' : 'Start voice request'}
              title={isRecording ? 'Listening — pause to auto-send' : 'Tap and speak'}
            >
              {isRecording ? <MicOff size={21} /> : <Mic size={21} />}
            </button>

            <button
              type="button"
              className={`babaji-eye-btn ${isStreamVisible ? 'active' : ''}`}
              onClick={() => setIsStreamVisible((v) => !v)}
              aria-label={isStreamVisible ? 'Hide Babaji stream' : 'Show Babaji stream'}
              title={isStreamVisible ? 'Hide info' : 'Show info'}
            >
              {isStreamVisible ? <Eye size={17} /> : <EyeOff size={17} />}
            </button>

            <form className="babaji-input-form" onSubmit={handleTextSubmit}>
              <input
                type="text"
                className="babaji-input"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={
                  lang === 'kn'
                    ? 'ಬಾಬಾಜಿಗೆ ಕೇಳಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ…'
                    : lang === 'hi'
                      ? 'बाबाजी से पूछें या लिखें…'
                      : 'Ask Babaji or type an item…'
                }
                aria-label="Message Babaji"
              />
              <button
                type="submit"
                className="babaji-send-btn"
                disabled={!textInput.trim() || uiState === 'SEARCHING_PRODUCTS'}
                aria-label="Send message"
              >
                <Send size={15} />
              </button>
            </form>
          </div>
        </aside>
      )}
    </>
  );
}
