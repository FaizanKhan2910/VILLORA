import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Home, Search, ShieldCheck, Store, Users } from 'lucide-react';
import { COPY, LANGUAGE_OPTIONS, type AppLanguage } from '../data/i18n';
import { BrandLogo } from '../components/BrandLogo';
import {
  consumePostAuthRedirect,
  createFamily,
  createHousehold,
  fetchRegistrationStatus,
  fetchVillages,
  hasAuthToken,
  joinFamily,
  joinHousehold,
  requestAddVillage,
  requestLoginOtp,
  requestRegisterOtp,
  saveProfile,
  searchHouseholds,
  verifyOtp,
  type HouseholdSummary,
  type VillageRecord,
} from '../lib/onboardingApi';
import { registerSupplierProfile } from '../lib/supplierApi';
import '../styles/villager.css';

interface RegisterPageProps {
  initialMode: 'register' | 'login';
  lang: AppLanguage;
  onLangChange: (lang: AppLanguage) => void;
  onNavigate: (to: string) => void;
}

type Step = 'LANG' | 'MOBILE' | 'SUPPLIER_BUSINESS' | 'PROFILE' | 'VILLAGE' | 'HOUSEHOLD' | 'FAMILY' | 'DONE';

export function RegisterPage({ initialMode, lang, onLangChange, onNavigate }: RegisterPageProps) {
  const t = COPY[lang];
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [accountType, setAccountType] = useState<'VILLAGER' | 'SUPPLIER' | 'SHG_LEADER'>(() => {
    if (typeof window !== 'undefined') {
      const r = new URLSearchParams(window.location.search).get('role');
      if (r === 'supplier') return 'SUPPLIER';
      if (r === 'leader') return 'SHG_LEADER';
    }
    return 'VILLAGER';
  });
  const [step, setStep] = useState<Step>(initialMode === 'login' ? 'MOBILE' : 'LANG');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Supplier Business Registration fields
  const [supAccountCategory, setSupAccountCategory] = useState<'STANDARD' | 'FARMER'>('STANDARD');
  const [supBusinessName, setSupBusinessName] = useState('');
  const [supOwnerName, setSupOwnerName] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [supVillage, setSupVillage] = useState('Chinnapura');
  const [supDistrict, setSupDistrict] = useState('Kolar');
  const [supCategory, setSupCategory] = useState('Dairy & Daily Essentials');
  const [supProducts, setSupProducts] = useState('Milk, Cooking Oil, Rice');
  const [supLocations, setSupLocations] = useState('Chinnapura, Hosahalli, Kodigehalli');
  const [supContact, setSupContact] = useState('');

  // Step 2: Mobile + OTP
  const [phone, setPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [simulatedOtp, setSimulatedOtp] = useState<string | null>(null);

  // Step 3: Profile
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');

  // Step 4: Village
  const [villages, setVillages] = useState<VillageRecord[]>([]);
  const [villageId, setVillageId] = useState<string | number>('');
  const [ward, setWard] = useState('');
  const [showAddVillage, setShowAddVillage] = useState(false);
  const [reqVillageName, setReqVillageName] = useState('');
  const [reqDistrict, setReqDistrict] = useState('Kolar');
  const [reqState, setReqState] = useState('Karnataka');
  const [villageReqMsg, setVillageReqMsg] = useState<string | null>(null);

  // Step 5: Household
  const [hhPath, setHhPath] = useState<'existing' | 'new'>('existing');
  const [hhQuery, setHhQuery] = useState('');
  const [hhResults, setHhResults] = useState<HouseholdSummary[]>([]);
  const [selectedHousehold, setSelectedHousehold] = useState<HouseholdSummary | null>(null);
  const [hhAddress, setHhAddress] = useState('');
  const [hhLandmark, setHhLandmark] = useState('');

  // Step 6: Family
  const [famPath, setFamPath] = useState<'create' | 'join'>('create');
  const [familyName, setFamilyName] = useState('');
  const [memberCount, setMemberCount] = useState(3);
  const [memberNames, setMemberNames] = useState<string[]>(['', '', '']);
  const [shgRef, setShgRef] = useState('');
  const [familyCodeInput, setFamilyCodeInput] = useState('');
  const [relationship, setRelationship] = useState('');

  // Step 8: Done
  const [createdFamilyCode, setCreatedFamilyCode] = useState<string | null>(null);
  const [finalState, setFinalState] = useState<string>('FAMILY_PENDING');

  // Resume registration if already authenticated
  useEffect(() => {
    if (!hasAuthToken()) return;
    fetchRegistrationStatus()
      .then((res) => {
        const roleUpper = (res.user.role || '').toUpperCase();
        if (roleUpper === 'CAPTAIN' || roleUpper === 'ADMIN' || roleUpper === 'SHG' || roleUpper === 'GRAM_SEVAK') {
          onNavigate(consumePostAuthRedirect('/verifier'));
          return;
        }
        if (roleUpper === 'SUPPLIER') {
          if (res.user.supplier_id || res.supplier) {
            onNavigate(consumePostAuthRedirect(res.user.is_farmer ? '/farmer' : '/supplier'));
          } else {
            setAccountType('SUPPLIER');
            setStep('SUPPLIER_BUSINESS');
          }
          return;
        }
        if (res.dashboard_state === 'FAMILY_VERIFIED' || res.next_step === 'COMPLETE') {
          onNavigate(consumePostAuthRedirect('/dashboard'));
          return;
        }
        if (res.user.name && res.user.name !== 'New Villager') {
          setFullName(res.user.name);
          setMemberNames((prev) => (prev[0] ? prev : [res.user.name, ...prev.slice(1)]));
        }
        if (res.user.village_id) setVillageId(res.user.village_id);
        if (res.household) setSelectedHousehold(res.household);
        if (res.next_step === 'PROFILE') setStep('PROFILE');
        else if (res.next_step === 'VILLAGE') setStep('VILLAGE');
        else if (res.next_step === 'HOUSEHOLD') setStep('HOUSEHOLD');
        else if (res.next_step === 'FAMILY') setStep('FAMILY');
      })
      .catch(() => {
        // token expired or invalid
      });
  }, [onNavigate]);

  useEffect(() => {
    if ((step === 'VILLAGE' || step === 'SUPPLIER_BUSINESS') && villages.length === 0) {
      fetchVillages().then(setVillages).catch(() => {});
    }
  }, [step, villages.length]);

  const handleSendOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = mode === 'register'
        ? await requestRegisterOtp(phone, lang)
        : await requestLoginOtp(phone);
      setOtpSent(true);
      setSimulatedOtp(res.simulated_otp ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await verifyOtp(phone, otp, mode, lang, accountType);
      const roleUpper = (res.user.role || '').toUpperCase();
      if (roleUpper === 'CAPTAIN' || roleUpper === 'ADMIN' || roleUpper === 'SHG' || roleUpper === 'GRAM_SEVAK' || (mode === 'register' && accountType === 'SHG_LEADER')) {
        onNavigate(consumePostAuthRedirect('/verifier'));
        return;
      }
      if (roleUpper === 'SUPPLIER' || res.user.supplier_id || (mode === 'register' && accountType === 'SUPPLIER')) {
        if (res.user.supplier_id || res.supplier) {
          onNavigate(consumePostAuthRedirect(res.user.is_farmer ? '/farmer' : '/supplier'));
          return;
        }
        setStep('SUPPLIER_BUSINESS');
        return;
      }
      if (res.dashboard_state === 'FAMILY_VERIFIED' || res.next_step === 'COMPLETE') {
        onNavigate(consumePostAuthRedirect('/dashboard'));
        return;
      }
      if (res.next_step === 'VILLAGE') setStep('VILLAGE');
      else if (res.next_step === 'HOUSEHOLD') setStep('HOUSEHOLD');
      else if (res.next_step === 'FAMILY') setStep('FAMILY');
      else setStep('PROFILE');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    setError(null);
    setBusy(true);
    try {
      await saveProfile({
        name: fullName,
        preferred_language: lang,
        email: email || undefined,
      });
      setMemberNames((prev) => (prev[0] ? prev : [fullName.trim(), ...prev.slice(1)]));
      setStep('VILLAGE');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save profile');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVillage = async () => {
    if (!villageId) {
      setError('Please select a village');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await saveProfile({
        name: fullName || 'Villager',
        preferred_language: lang,
        village_id: villageId,
        ward: ward || undefined,
      });
      setStep('HOUSEHOLD');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save village');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestVillage = async () => {
    setError(null);
    setBusy(true);
    try {
      await requestAddVillage({ village_name: reqVillageName, district: reqDistrict, state: reqState });
      setVillageReqMsg('Village request submitted for captain/admin review.');
      setShowAddVillage(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit request');
    } finally {
      setBusy(false);
    }
  };

  const handleSearchHouseholds = async () => {
    setError(null);
    setBusy(true);
    try {
      const list = await searchHouseholds(hhQuery);
      setHhResults(list);
      if (list.length === 0) setError('No matching household found. You can register a new household.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectExistingHousehold = async (hh: HouseholdSummary) => {
    setError(null);
    setBusy(true);
    try {
      await joinHousehold(hh.id);
      setSelectedHousehold(hh);
      setStep('FAMILY');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not associate household');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateHousehold = async () => {
    setError(null);
    setBusy(true);
    try {
      const hh = await createHousehold({
        village_id: villageId || 1,
        address: hhAddress,
        head_of_household: fullName,
        landmark_description: hhLandmark || undefined,
      });
      setSelectedHousehold(hh);
      setStep('FAMILY');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to register household');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFamily = async () => {
    setError(null);
    setBusy(true);
    try {
      if (famPath === 'create') {
        if (!selectedHousehold) throw new Error('Household is required');
        const cleanedNames = memberNames.slice(0, memberCount).map((n) => n.trim()).filter(Boolean);
        const fam = await createFamily({
          household_id: selectedHousehold.id,
          family_name: familyName,
          member_count: memberCount,
          member_names: cleanedNames,
          shg_vouching_reference: shgRef || undefined,
        });
        setCreatedFamilyCode(fam.family_code);
        setFinalState('FAMILY_PENDING');
      } else {
        await joinFamily(familyCodeInput, relationship);
        setCreatedFamilyCode(familyCodeInput.toUpperCase());
        setFinalState('FAMILY_PENDING');
      }
      setStep('DONE');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Family registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSupplierBusiness = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await registerSupplierProfile({
        business_name: supBusinessName,
        owner_name: supOwnerName,
        mobile_number: phone || undefined,
        address: supAddress,
        village_or_town: supVillage,
        district: supDistrict,
        business_category: supAccountCategory === 'FARMER' ? 'Agriculture & Farm Produce' : supCategory,
        products_supplied: supProducts.split(',').map((s) => s.trim()).filter(Boolean),
        available_delivery_locations: supLocations.split(',').map((s) => s.trim()).filter(Boolean),
        serviceable_clusters: [1, 2],
        contact_info: supContact || phone || undefined,
        is_categorised: supAccountCategory === 'FARMER',
        supplier_category: supAccountCategory === 'FARMER' ? 'FARMER' : undefined,
      });
      onNavigate(res.user?.is_farmer ? '/farmer' : '/supplier');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to register supplier business');
    } finally {
      setBusy(false);
    }
  };

  const stepOrder: Step[] = accountType === 'SUPPLIER'
    ? ['LANG', 'MOBILE', 'SUPPLIER_BUSINESS']
    : ['LANG', 'MOBILE', 'PROFILE', 'VILLAGE', 'HOUSEHOLD', 'FAMILY', 'DONE'];
  const currentIdx = stepOrder.indexOf(step);

  const isWideStep = step === 'LANG' || step === 'SUPPLIER_BUSINESS' || step === 'HOUSEHOLD' || step === 'FAMILY';

  return (
    <div className="hs-auth-shell">
      <header className="hs-auth-topbar">
        <button type="button" className="hs-brand" style={{ color: '#fbf4e4' }} onClick={() => onNavigate('/')}>
          <ArrowLeft size={18} />
          <BrandLogo size={30} />
          <span>{t.brandTitle}</span>
        </button>
        <div className="hs-topbar-actions">
          <select
            aria-label="Language"
            className="hs-auth-lang-pill"
            value={lang}
            onChange={(e) => onLangChange(e.target.value as AppLanguage)}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.nativeName}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main className="hs-auth-main">
        <div className={`hs-deck-stage ${isWideStep ? 'wide' : ''}`}>
          <div className="hs-deck-back-1" aria-hidden="true" />
          <div className="hs-deck-back-2" aria-hidden="true" />

          <div key={step} className="hs-deck-card">
            <div className="hs-deck-progress" aria-label="Registration progress">
              {stepOrder.map((s, idx) => (
                <div
                  key={s}
                  className={`hs-deck-pill ${idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : ''}`}
                />
              ))}
            </div>

            {error && <div className="hs-alert hs-alert-error">{error}</div>}
            {villageReqMsg && <div className="hs-alert hs-alert-info">{villageReqMsg}</div>}

        {step === 'LANG' && (
          <section>
            <div className="hs-deck-emblem">
              <BrandLogo size={46} />
            </div>
            <h1 className="hs-deck-heading">{t.welcomeTitle}</h1>
            <p className="hs-deck-sub">{t.welcomeSubtitle}</p>
            <p className="hs-label">{t.chooseLanguage}</p>
            <div className="hs-lang-grid">
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className={`hs-lang-btn ${lang === opt.code ? 'selected' : ''}`}
                  onClick={() => onLangChange(opt.code)}
                >
                  <span>{opt.nativeName}</span>
                  <small>{opt.englishName}</small>
                </button>
              ))}
            </div>
            <p className="hs-label" style={{ marginTop: 14 }}>Choose Account Type</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 18 }}>
              <button
                type="button"
                className={`hs-lang-btn ${accountType === 'VILLAGER' ? 'selected' : ''}`}
                onClick={() => setAccountType('VILLAGER')}
              >
                <Users size={18} style={{ marginBottom: 4 }} />
                <span>Regular User / Villager</span>
                <small>Join village pools &amp; buy</small>
              </button>
              <button
                type="button"
                className={`hs-lang-btn ${accountType === 'SUPPLIER' ? 'selected' : ''}`}
                onClick={() => setAccountType('SUPPLIER')}
              >
                <Store size={18} style={{ marginBottom: 4 }} />
                <span>Supplier</span>
                <small>List catalogue &amp; fulfil</small>
              </button>
              <button
                type="button"
                className={`hs-lang-btn ${accountType === 'SHG_LEADER' ? 'selected' : ''}`}
                onClick={() => setAccountType('SHG_LEADER')}
              >
                <ShieldCheck size={18} style={{ marginBottom: 4 }} />
                <span>SHG Leader</span>
                <small>Verify families &amp; suppliers</small>
              </button>
            </div>
            <button type="button" className="hs-deck-cta" onClick={() => setStep('MOBILE')}>
              <span>{t.continueBtn}</span>
              <ArrowRight size={17} />
            </button>
            <div style={{ marginTop: 14, textAlign: 'center' }}>
              <button
                type="button"
                className="hs-deck-secondary-pill"
                onClick={() => {
                  setMode('login');
                  setStep('MOBILE');
                }}
              >
                {t.alreadyRegisteredLink}
              </button>
            </div>
            <div className="hs-deck-trust">SHG Verified • Kolar District • Collective Pricing</div>
          </section>
        )}

        {step === 'MOBILE' && (
          <section>
            <div className="hs-deck-emblem">
              <BrandLogo size={46} />
            </div>
            <h1 className="hs-deck-heading">
              {mode === 'login' ? `Welcome back to ${t.brandTitle}` : t.mobileTitle}
            </h1>
            <p className="hs-deck-sub">
              {mode === 'login'
                ? 'Sign in with your 10-digit mobile number to access your village collective'
                : 'Enter your 10-digit mobile number to receive a verification OTP'}
            </p>
            <div className="hs-field">
              <label className="hs-label" htmlFor="hs-phone" style={{ textAlign: 'center' }}>{t.mobilePlaceholder}</label>
              <div className="hs-phone-pill-box">
                <span className="hs-phone-prefix" aria-hidden="true">🇮🇳 +91</span>
                <input
                  id="hs-phone"
                  type="tel"
                  inputMode="numeric"
                  className="hs-phone-pill-input"
                  placeholder="98450 12345"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            {!otpSent ? (
              <button type="button" className="hs-deck-cta" disabled={busy || phone.length < 10} onClick={handleSendOtp}>
                <span>{t.sendOtp}</span>
                <ArrowRight size={17} />
              </button>
            ) : (
              <div className="hs-deck-animate-sub">
                {simulatedOtp && (
                  <div className="hs-alert hs-alert-info">
                    {t.simulatedOtpNote} <strong>{simulatedOtp}</strong>
                  </div>
                )}
                <div className="hs-field">
                  <label className="hs-label" htmlFor="hs-otp">{t.otpLabel}</label>
                  <input
                    id="hs-otp"
                    type="text"
                    inputMode="numeric"
                    className="hs-input"
                    placeholder="123456"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value)}
                  />
                </div>
                <button type="button" className="hs-deck-cta" disabled={busy || otp.length < 4} onClick={handleVerifyOtp}>
                  <span>{t.verifyOtp}</span>
                  <ArrowRight size={17} />
                </button>
              </div>
            )}

            <div style={{ marginTop: 14, textAlign: 'center' }}>
              <button
                type="button"
                className="hs-deck-secondary-pill"
                onClick={() => {
                  const nextMode = mode === 'register' ? 'login' : 'register';
                  setMode(nextMode);
                  setOtpSent(false);
                  setSimulatedOtp(null);
                  setError(null);
                  if (nextMode === 'register') {
                    setStep('LANG');
                  }
                }}
              >
                {mode === 'register' ? t.alreadyRegisteredLink : t.newUserLink}
              </button>
            </div>
            <div className="hs-deck-trust">SHG Verified • Kolar District • Collective Pricing</div>
          </section>
        )}

        {step === 'SUPPLIER_BUSINESS' && (
          <section>
            <h1 className="hs-title">
              <Store size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
              Supplier Business Registration
            </h1>
            <p className="hs-subtitle">
              Your supplier account also works as a regular Halli Santhe user — no separate account needed.
            </p>
            <div className="hs-field">
              <span className="hs-label">Supplier Category *</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  className={`hs-lang-btn ${supAccountCategory === 'STANDARD' ? 'selected' : ''}`}
                  onClick={() => setSupAccountCategory('STANDARD')}
                >
                  <span>Standard Supplier</span>
                  <small>Wholesale / retail catalogue &amp; pools</small>
                </button>
                <button
                  type="button"
                  className={`hs-lang-btn ${supAccountCategory === 'FARMER' ? 'selected' : ''}`}
                  onClick={() => setSupAccountCategory('FARMER')}
                >
                  <span>Farmer (Direct Produce)</span>
                  <small>Post &amp; sell farm harvest directly</small>
                </button>
              </div>
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-biz">{supAccountCategory === 'FARMER' ? 'Farm / Farmer Name *' : 'Business / Supplier Name *'}</label>
              <input id="sup-biz" className="hs-input" value={supBusinessName} onChange={(e) => setSupBusinessName(e.target.value)} placeholder="e.g. Kolar Dairy Cooperative" />
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-owner">Owner Name *</label>
              <input id="sup-owner" className="hs-input" value={supOwnerName} onChange={(e) => setSupOwnerName(e.target.value)} placeholder="Full name of owner" />
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-addr">Business Address *</label>
              <input id="sup-addr" className="hs-input" value={supAddress} onChange={(e) => setSupAddress(e.target.value)} placeholder="Shop / godown address" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="hs-field">
                <label className="hs-label" htmlFor="sup-vil">Village / Town *</label>
                <select
                  id="sup-vil"
                  className="hs-select"
                  value={supVillage}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSupVillage(val);
                    const match = villages.find((v) => v.name === val);
                    if (match?.district) {
                      setSupDistrict(match.district);
                    }
                  }}
                >
                  {(villages.length > 0
                    ? villages.map((v) => v.name)
                    : ['Chinnapura', 'Hosahalli', 'Kodigehalli']
                  ).map((vName) => (
                    <option key={vName} value={vName}>
                      {vName}
                    </option>
                  ))}
                  {supVillage &&
                    !villages.some((v) => v.name === supVillage) &&
                    !['Chinnapura', 'Hosahalli', 'Kodigehalli'].includes(supVillage) && (
                      <option value={supVillage}>{supVillage}</option>
                    )}
                </select>
              </div>
              <div className="hs-field">
                <label className="hs-label" htmlFor="sup-dist">District *</label>
                <input id="sup-dist" className="hs-input" value={supDistrict} onChange={(e) => setSupDistrict(e.target.value)} />
              </div>
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-cat">Business Category *</label>
              <input id="sup-cat" className="hs-input" value={supCategory} onChange={(e) => setSupCategory(e.target.value)} placeholder="Dairy, Grains, Cooking Oil..." />
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-prod">Products Supplied (comma-separated)</label>
              <input id="sup-prod" className="hs-input" value={supProducts} onChange={(e) => setSupProducts(e.target.value)} />
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-loc">Available Delivery Locations (comma-separated)</label>
              <input id="sup-loc" className="hs-input" value={supLocations} onChange={(e) => setSupLocations(e.target.value)} />
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="sup-contact">Contact Info</label>
              <input id="sup-contact" className="hs-input" value={supContact} onChange={(e) => setSupContact(e.target.value)} placeholder={phone || '+919845012345'} />
            </div>
            <button
              type="button"
              className="hs-btn hs-btn-primary"
              disabled={busy || !supBusinessName.trim() || !supOwnerName.trim() || !supAddress.trim()}
              onClick={handleSaveSupplierBusiness}
            >
              Complete Supplier Registration
            </button>
          </section>
        )}

        {step === 'PROFILE' && (
          <section>
            <h1 className="hs-title">{t.profileTitle}</h1>
            <div className="hs-field">
              <label className="hs-label" htmlFor="hs-name">{t.fullNameLabel}</label>
              <input
                id="hs-name"
                type="text"
                className="hs-input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="hs-email">{t.emailOptional}</label>
              <input
                id="hs-email"
                type="email"
                className="hs-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <button type="button" className="hs-btn hs-btn-primary" disabled={busy || !fullName.trim()} onClick={handleSaveProfile}>
              {t.continueBtn}
            </button>
          </section>
        )}

        {step === 'VILLAGE' && (
          <section>
            <h1 className="hs-title">{t.villageTitle}</h1>
            <div className="hs-field">
              <label className="hs-label" htmlFor="hs-village">{t.selectVillage}</label>
              <select
                id="hs-village"
                className="hs-select"
                value={String(villageId)}
                onChange={(e) => setVillageId(e.target.value)}
              >
                <option value="">{t.selectVillage}</option>
                {villages.map((v) => (
                  <option key={String(v.id)} value={String(v.id)}>
                    {v.name}{v.taluk ? ` — ${v.taluk} Taluk` : ''} ({v.district}, {v.state})
                  </option>
                ))}
              </select>
            </div>
            <div className="hs-field">
              <label className="hs-label" htmlFor="hs-ward">{t.wardOptional}</label>
              <input
                id="hs-ward"
                type="text"
                className="hs-input"
                value={ward}
                onChange={(e) => setWard(e.target.value)}
              />
            </div>
            <button type="button" className="hs-btn hs-btn-primary" disabled={busy || !villageId} onClick={handleSaveVillage}>
              {t.continueBtn}
            </button>
            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="hs-btn hs-btn-secondary hs-btn-sm"
                onClick={() => setShowAddVillage(!showAddVillage)}
              >
                {t.requestVillageToggle}
              </button>
            </div>
            {showAddVillage && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #dfd3bd' }}>
                <div className="hs-field">
                  <label className="hs-label">Village name</label>
                  <input className="hs-input" value={reqVillageName} onChange={(e) => setReqVillageName(e.target.value)} />
                </div>
                <div className="hs-row" style={{ marginBottom: 10 }}>
                  <input className="hs-input" placeholder="District" value={reqDistrict} onChange={(e) => setReqDistrict(e.target.value)} />
                  <input className="hs-input" placeholder="State" value={reqState} onChange={(e) => setReqState(e.target.value)} />
                </div>
                <button type="button" className="hs-btn hs-btn-secondary" onClick={handleRequestVillage}>
                  Submit Village Request
                </button>
              </div>
            )}
          </section>
        )}

        {step === 'HOUSEHOLD' && (
          <section>
            <h1 className="hs-title">
              <Home size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
              {t.householdTitle}
            </h1>
            <p className="hs-subtitle">{t.householdPrompt}</p>
            <div className="hs-row" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`hs-btn hs-btn-sm ${hhPath === 'existing' ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                onClick={() => setHhPath('existing')}
              >
                {t.existingHousehold}
              </button>
              <button
                type="button"
                className={`hs-btn hs-btn-sm ${hhPath === 'new' ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                onClick={() => setHhPath('new')}
              >
                {t.newHousehold}
              </button>
            </div>

            {hhPath === 'existing' ? (
              <div>
                <div className="hs-row" style={{ marginBottom: 12 }}>
                  <input
                    className="hs-input"
                    placeholder={t.searchPlaceholder}
                    value={hhQuery}
                    onChange={(e) => setHhQuery(e.target.value)}
                  />
                  <button type="button" className="hs-btn hs-btn-secondary" onClick={handleSearchHouseholds}>
                    <Search size={18} />
                    {t.searchBtn}
                  </button>
                </div>
                {hhResults.map((hh) => (
                  <div key={String(hh.id)} className="hs-card" style={{ padding: 12 }}>
                    <strong>{hh.household_code}</strong> — {hh.village}
                    <div style={{ fontSize: '0.88rem', color: '#52473a', margin: '4px 0 8px' }}>
                      {hh.address || hh.head_of_household}
                    </div>
                    <button
                      type="button"
                      className="hs-btn hs-btn-primary hs-btn-sm"
                      onClick={() => handleSelectExistingHousehold(hh)}
                    >
                      {t.existingHousehold}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div>
                <div className="hs-field">
                  <label className="hs-label">{t.addressLabel}</label>
                  <input className="hs-input" value={hhAddress} onChange={(e) => setHhAddress(e.target.value)} />
                </div>
                <div className="hs-field">
                  <label className="hs-label">{t.landmarkLabel}</label>
                  <input className="hs-input" value={hhLandmark} onChange={(e) => setHhLandmark(e.target.value)} />
                </div>
                <button
                  type="button"
                  className="hs-btn hs-btn-primary"
                  disabled={busy || hhAddress.trim().length < 3}
                  onClick={handleCreateHousehold}
                >
                  {t.continueBtn}
                </button>
              </div>
            )}
          </section>
        )}

        {step === 'FAMILY' && (
          <section>
            <h1 className="hs-title">
              <Users size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
              {t.familyTitle}
            </h1>
            <p className="hs-subtitle">{t.familyPrompt}</p>
            {selectedHousehold && (
              <div className="hs-alert hs-alert-info">
                Household: <strong>{selectedHousehold.household_code}</strong> ({selectedHousehold.village})
              </div>
            )}
            <div className="hs-row" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`hs-btn hs-btn-sm ${famPath === 'create' ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                onClick={() => setFamPath('create')}
              >
                {t.createFamily}
              </button>
              <button
                type="button"
                className={`hs-btn hs-btn-sm ${famPath === 'join' ? 'hs-btn-primary' : 'hs-btn-secondary'}`}
                onClick={() => setFamPath('join')}
              >
                {t.joinFamily}
              </button>
            </div>

            {famPath === 'create' ? (
              <div>
                <div className="hs-field">
                  <label className="hs-label">{t.familyNameLabel}</label>
                  <input className="hs-input" value={familyName} onChange={(e) => setFamilyName(e.target.value)} />
                </div>
                <div className="hs-field">
                  <label className="hs-label">{t.memberCountLabel}</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    className="hs-input"
                    value={memberCount}
                    onChange={(e) => {
                      const next = Math.min(25, Math.max(1, Number(e.target.value) || 1));
                      setMemberCount(next);
                      setMemberNames((prev) => {
                        const copy = [...prev];
                        while (copy.length < next) {
                          copy.push(copy.length === 0 && fullName.trim() ? fullName.trim() : '');
                        }
                        return copy.slice(0, next);
                      });
                    }}
                  />
                </div>
                <div className="hs-field">
                  <label className="hs-label">Names of family members</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {Array.from({ length: memberCount }, (_, idx) => {
                      const val = memberNames[idx] ?? (idx === 0 ? fullName : '');
                      return (
                        <input
                          key={idx}
                          type="text"
                          className="hs-input"
                          placeholder={idx === 0 ? 'Member 1 (Primary contact)' : `Member ${idx + 1} name`}
                          value={val}
                          onChange={(e) => {
                            const value = e.target.value;
                            setMemberNames((prev) => {
                              const copy = [...prev];
                              while (copy.length < memberCount) copy.push('');
                              copy[idx] = value;
                              return copy;
                            });
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
                <div className="hs-field">
                  <label className="hs-label">{t.shgRefLabel}</label>
                  <input className="hs-input" placeholder="SHG-CHN-01" value={shgRef} onChange={(e) => setShgRef(e.target.value)} />
                </div>
                <button
                  type="button"
                  className="hs-btn hs-btn-primary"
                  disabled={
                    busy ||
                    familyName.trim().length < 2 ||
                    Array.from({ length: memberCount }, (_, idx) => (memberNames[idx] ?? (idx === 0 ? fullName : '')).trim()).some((n) => !n)
                  }
                  onClick={handleSubmitFamily}
                >
                  {t.submitRegistration}
                </button>
              </div>
            ) : (
              <div>
                <div className="hs-field">
                  <label className="hs-label">{t.familyCodeLabel}</label>
                  <input className="hs-input" placeholder="HS-FAM-000124" value={familyCodeInput} onChange={(e) => setFamilyCodeInput(e.target.value)} />
                </div>
                <div className="hs-field">
                  <label className="hs-label">{t.relationshipLabel}</label>
                  <input className="hs-input" placeholder="Spouse / Daughter / Brother" value={relationship} onChange={(e) => setRelationship(e.target.value)} />
                </div>
                <button
                  type="button"
                  className="hs-btn hs-btn-primary"
                  disabled={busy || !familyCodeInput.trim() || !relationship.trim()}
                  onClick={handleSubmitFamily}
                >
                  {t.submitRegistration}
                </button>
              </div>
            )}
          </section>
        )}

        {step === 'DONE' && (
          <section style={{ textAlign: 'center' }}>
            <CheckCircle2 size={44} color="#266b46" style={{ marginBottom: 10 }} />
            <h1 className="hs-title">{t.pendingBanner}</h1>
            {createdFamilyCode && (
              <p style={{ fontSize: '1.15rem', fontWeight: 700, margin: '8px 0' }}>
                {createdFamilyCode}
              </p>
            )}
            <p className="hs-subtitle">
              {finalState === 'FAMILY_PENDING'
                ? 'Your village captain or SHG coordinator will verify your family details shortly.'
                : 'Your family is verified!'}
            </p>
            <button
              type="button"
              className="hs-deck-cta"
              onClick={() => onNavigate(consumePostAuthRedirect('/dashboard'))}
            >
              <ShieldCheck size={18} />
              <span>{t.dashboardTitle}</span>
            </button>
          </section>
        )}
          </div>
        </div>
      </main>
    </div>
  );
}
