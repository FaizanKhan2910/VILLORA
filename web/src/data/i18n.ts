export type AppLanguage = 'kn' | 'te' | 'hi' | 'en';

export const LANGUAGE_OPTIONS: { code: AppLanguage; nativeName: string; englishName: string }[] = [
  { code: 'kn', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi' },
  { code: 'en', nativeName: 'English', englishName: 'English' },
];

export interface OnboardingCopy {
  brandTitle: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  chooseLanguage: string;
  continueBtn: string;
  backBtn: string;
  mobileTitle: string;
  mobilePlaceholder: string;
  sendOtp: string;
  verifyOtp: string;
  otpLabel: string;
  simulatedOtpNote: string;
  alreadyRegisteredLink: string;
  newUserLink: string;
  loginTitle: string;
  profileTitle: string;
  fullNameLabel: string;
  emailOptional: string;
  villageTitle: string;
  selectVillage: string;
  wardOptional: string;
  requestVillageToggle: string;
  householdTitle: string;
  householdPrompt: string;
  existingHousehold: string;
  newHousehold: string;
  searchPlaceholder: string;
  searchBtn: string;
  addressLabel: string;
  landmarkLabel: string;
  familyTitle: string;
  familyPrompt: string;
  createFamily: string;
  joinFamily: string;
  familyNameLabel: string;
  memberCountLabel: string;
  shgRefLabel: string;
  familyCodeLabel: string;
  relationshipLabel: string;
  submitRegistration: string;
  pendingBanner: string;
  dashboardTitle: string;
  discoverPools: string;
  myOrders: string;
  mySavings: string;
  familyDetails: string;
  notifications: string;
  pickupDelivery: string;
  voiceOrder: string;
  joinPoolBtn: string;
  shopPrice: string;
  expectedPrice: string;
  nextPrice: string;
  remainingDemand: string;
  familiesJoined: string;
  totalSavings: string;
  monthlySavings: string;
  completedOrders: string;
  verifierDashboard: string;
  logout: string;
}

export const COPY: Record<AppLanguage, OnboardingCopy> = {
  kn: {
    brandTitle: 'ಹಳ್ಳಿ ಸಂತೆ',
    welcomeTitle: 'ಹಳ್ಳಿ ಸಂತೆಗೆ ಸ್ವಾಗತ',
    welcomeSubtitle: 'ನಮ್ಮ ಗ್ರಾಮದ ಕುಟುಂಬಗಳು ಒಟ್ಟಾಗಿ ಖರೀದಿಸಿ ದಿನಸಿ ಮತ್ತು ಹಾಲಿನ ಮೇಲೆ ಉಳಿತಾಯ ಮಾಡಿ.',
    chooseLanguage: 'ನಿಮ್ಮ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    continueBtn: 'ಮುಂದುವರಿಯಿರಿ',
    backBtn: 'ಹಿಂದಕ್ಕೆ',
    mobileTitle: 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ನೋಂದಣಿ',
    mobilePlaceholder: '10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ',
    sendOtp: 'OTP ಕಳುಹಿಸಿ',
    verifyOtp: 'OTP ದೃಢೀಕರಿಸಿ',
    otpLabel: '6 ಅಂಕಿಯ OTP ನಮೂದಿಸಿ',
    simulatedOtpNote: 'ಹ್ಯಾಕಥಾನ್ ಡೆಮೊ OTP:',
    alreadyRegisteredLink: 'ಈಗಾಗಲೇ ಖಾತೆ ಇದೆಯೇ? ಲಾಗಿನ್ ಮಾಡಿ',
    newUserLink: 'ಹೊಸ ಬಳಕೆದಾರರೇ? ನೋಂದಾಯಿಸಿ',
    loginTitle: 'ಹಳ್ಳಿ ಸಂತೆ ಲಾಗಿನ್',
    profileTitle: 'ನಿಮ್ಮ ವಿವರಗಳು',
    fullNameLabel: 'ಪೂರ್ಣ ಹೆಸರು',
    emailOptional: 'ಇಮೇಲ್ (ಐಚ್ಛಿಕ)',
    villageTitle: 'ನಿಮ್ಮ ಗ್ರಾಮವನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    selectVillage: 'ಗ್ರಾಮವನ್ನು ಆರಿಸಿ',
    wardOptional: 'ವಾರ್ಡ್ / ಬೀದಿ (ಐಚ್ಛಿಕ)',
    requestVillageToggle: 'ನಿಮ್ಮ ಗ್ರಾಮ ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲವೇ? ಸೇರಿಸಲು ವಿನಂತಿಸಿ',
    householdTitle: 'ಮನೆಯ ವಿವರ',
    householdPrompt: 'ನಿಮ್ಮ ಮನೆ ಈಗಾಗಲೇ ಹಳ್ಳಿ ಸಂತೆಯಲ್ಲಿ ನೋಂದಾಯಿಸಲಾಗಿದೆಯೇ?',
    existingHousehold: 'ಈಗಾಗಲೇ ಇರುವ ಮನೆಗೆ ಸೇರಿ',
    newHousehold: 'ಹೊಸ ಮನೆ ನೋಂದಾಯಿಸಿ',
    searchPlaceholder: 'ಮನೆ ಕೋಡ್ (HS-HH-...) ಅಥವಾ ಫೋನ್',
    searchBtn: 'ಹುಡುಕಿ',
    addressLabel: 'ಮನೆಯ ವಿಳಾಸ / ಸ್ಥಳ',
    landmarkLabel: 'ಗುರುತು (ಉದಾ: ಅರಳಿ ಮರದ ಹತ್ತಿರ)',
    familyTitle: 'ಕುಟುಂಬ ನೋಂದಣಿ',
    familyPrompt: 'ಹೊಸ ಕುಟುಂಬವನ್ನು ನೋಂದಾಯಿಸುತ್ತಿದ್ದೀರಾ ಅಥವಾ ಇರುವ ಕುಟುಂಬಕ್ಕೆ ಸೇರುತ್ತಿದ್ದೀರಾ?',
    createFamily: 'ಹೊಸ ಕುಟುಂಬ ರಚಿಸಿ',
    joinFamily: 'ಇರುವ ಕುಟುಂಬಕ್ಕೆ ಸೇರಿ',
    familyNameLabel: 'ಕುಟುಂಬದ ಹೆಸರು',
    memberCountLabel: 'ಕುಟುಂಬದ ಸದಸ್ಯರ ಸಂಖ್ಯೆ',
    shgRefLabel: 'SHG / ಸ್ವಸಹಾಯ ಸಂಘದ ಕೋಡ್ (ಐಚ್ಛಿಕ)',
    familyCodeLabel: 'ಕುಟುಂಬ ಕೋಡ್ (HS-FAM-...)',
    relationshipLabel: 'ಪ್ರಾಥಮಿಕ ಸದಸ್ಯರೊಂದಿಗಿನ ಸಂಬಂಧ',
    submitRegistration: 'ನೋಂದಣಿ ಸಲ್ಲಿಸಿ',
    pendingBanner: 'ನಿಮ್ಮ ಕುಟುಂಬ ನೋಂದಣಿ ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ.',
    dashboardTitle: 'ಗ್ರಾಮಸ್ಥರ ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    discoverPools: 'ಸಕ್ರಿಯ ಪೂಲ್‌ಗಳು',
    myOrders: 'ನನ್ನ ಆರ್ಡರ್‌ಗಳು',
    mySavings: 'ನನ್ನ ಉಳಿತಾಯ',
    familyDetails: 'ಕುಟುಂಬದ ವಿವರ',
    notifications: 'ಸೂಚನೆಗಳು',
    pickupDelivery: 'ಪಿಕಪ್ ಮತ್ತು ವಿತರಣೆ',
    voiceOrder: 'ಧ್ವನಿ ಮೂಲಕ ಆರ್ಡರ್',
    joinPoolBtn: 'ಪೂಲ್‌ಗೆ ಸೇರಿ',
    shopPrice: 'ಸ್ಥಳೀಯ ಅಂಗಡಿ ಬೆಲೆ',
    expectedPrice: 'ಪ್ರಸ್ತುತ ಪೂಲ್ ಬೆಲೆ',
    nextPrice: 'ಮುಂದಿನ ದರ',
    remainingDemand: 'ಉಳಿದ ಬೇಡಿಕೆ',
    familiesJoined: 'ಭಾಗವಹಿಸಿದ ಕುಟುಂಬಗಳು',
    totalSavings: 'ಒಟ್ಟು ಉಳಿತಾಯ',
    monthlySavings: 'ಈ ತಿಂಗಳ ಉಳಿತಾಯ',
    completedOrders: 'ಪೂರ್ಣಗೊಂಡ ಆರ್ಡರ್‌ಗಳು',
    verifierDashboard: 'ಪರಿಶೀಲನಾ ಪ್ಯಾನೆಲ್',
    logout: 'ಲಾಗ್ ಔಟ್',
  },
  te: {
    brandTitle: 'హళ్లి సంతె',
    welcomeTitle: 'హళ్లి సంతెకు స్వాగతం',
    welcomeSubtitle: 'గ్రామ కుటుంబాలు కలిసి కొనుగోలు చేసి నిత్యావసరాలపై ఆదా చేయండి.',
    chooseLanguage: 'మీ భాషను ఎంచుకోండి',
    continueBtn: 'కొనసాగించండి',
    backBtn: 'వెనుకకు',
    mobileTitle: 'మొబైల్ నంబర్ నమోదు',
    mobilePlaceholder: '10 అంకెల మొబైల్ నంబర్',
    sendOtp: 'OTP పంపండి',
    verifyOtp: 'OTP నిర్ధారించండి',
    otpLabel: '6 అంకెల OTP నమోదు చేయండి',
    simulatedOtpNote: 'డెమో OTP:',
    alreadyRegisteredLink: 'ఇప్పటికే ఖాతా ఉందా? లాగిన్ చేయండి',
    newUserLink: 'కొత్త వినియోగదారా? నమోదు చేసుకోండి',
    loginTitle: 'హళ్లి సంతె లాగిన్',
    profileTitle: 'వ్యక్తిగత వివరాలు',
    fullNameLabel: 'పూర్తి పేరు',
    emailOptional: 'ఇమెయిల్ (ఐచ్ఛికం)',
    villageTitle: 'మీ గ్రామాన్ని ఎంచుకోండి',
    selectVillage: 'గ్రామాన్ని ఎంచుకోండి',
    wardOptional: 'వార్డు / వీధి (ఐచ్ఛికం)',
    requestVillageToggle: 'మీ గ్రామం లేదా? జోడించమని అభ్యర్థించండి',
    householdTitle: 'ఇంటి వివరాలు',
    householdPrompt: 'మీ ఇల్లు ఇప్పటికే హళ్లి సంతెలో నమోదైందా?',
    existingHousehold: 'ఉన్న ఇంట్లో చేరండి',
    newHousehold: 'కొత్త ఇల్లు నమోదు చేయండి',
    searchPlaceholder: 'ఇంటి కోడ్ లేదా ఫోన్ నంబర్',
    searchBtn: 'వెతకండి',
    addressLabel: 'ఇంటి చిరునామా',
    landmarkLabel: 'గుర్తు',
    familyTitle: 'కుటుంబ నమోదు',
    familyPrompt: 'కొత్త కుటుంబాన్ని నమోదు చేస్తున్నారా లేదా ఉన్న కుటుంబంలో చేరుతున్నారా?',
    createFamily: 'కొత్త కుటుంబం సృష్టించండి',
    joinFamily: 'ఉన్న కుటుంబంలో చేరండి',
    familyNameLabel: 'కుటుంబం పేరు',
    memberCountLabel: 'కుటుంబ సభ్యుల సంఖ్య',
    shgRefLabel: 'SHG రిఫరెన్స్ (ఐచ్ఛికం)',
    familyCodeLabel: 'కుటుంబ కోడ్ (HS-FAM-...)',
    relationshipLabel: 'ప్రధాన వ్యక్తితో సంబంధం',
    submitRegistration: 'నమోదు సమర్పించండి',
    pendingBanner: 'మీ కుటుంబ నమోదు పరిశీలనలో ఉంది.',
    dashboardTitle: 'గ్రామస్థుల డ్యాష్‌బోర్డ్',
    discoverPools: 'సక్రియ పూల్స్',
    myOrders: 'నా ఆర్డర్లు',
    mySavings: 'నా పొదుపు',
    familyDetails: 'కుటుంబ వివరాలు',
    notifications: 'సూచనలు',
    pickupDelivery: 'పికప్ & డెలివరీ',
    voiceOrder: 'వాయిస్ ద్వారా ఆర్డర్',
    joinPoolBtn: 'పూల్‌లో చేరండి',
    shopPrice: 'దుకాణం ధర',
    expectedPrice: 'ప్రస్తుత పూల్ ధర',
    nextPrice: 'తదుపరి ధర',
    remainingDemand: 'మిగిలిన డిమాండ్',
    familiesJoined: 'పాల్గొన్న కుటుంబాలు',
    totalSavings: 'మొత్తం పొదుపు',
    monthlySavings: 'నెలవారీ పొదుపు',
    completedOrders: 'పూర్తయిన ఆర్డర్లు',
    verifierDashboard: 'పరిశీలన ప్యానెల్',
    logout: 'లాగ్ అవుట్',
  },
  hi: {
    brandTitle: 'हल्ली संते',
    welcomeTitle: 'हल्ली संते में आपका स्वागत है',
    welcomeSubtitle: 'गाँव के परिवार मिलकर खरीदारी करें और रोज़मर्रा के सामान पर बचत करें।',
    chooseLanguage: 'अपनी भाषा चुनें',
    continueBtn: 'आगे बढ़ें',
    backBtn: 'पीछे',
    mobileTitle: 'मोबाइल नंबर पंजीकरण',
    mobilePlaceholder: '10 अंकों का मोबाइल नंबर',
    sendOtp: 'OTP भेजें',
    verifyOtp: 'OTP सत्यापित करें',
    otpLabel: '6 अंकों का OTP दर्ज करें',
    simulatedOtpNote: 'डेमो OTP:',
    alreadyRegisteredLink: 'पहले से खाता है? लॉगिन करें',
    newUserLink: 'नए उपयोगकर्ता? पंजीकरण करें',
    loginTitle: 'हल्ली संते लॉगिन',
    profileTitle: 'व्यक्तिगत जानकारी',
    fullNameLabel: 'पूरा नाम',
    emailOptional: 'ईमेल (वैकल्पिक)',
    villageTitle: 'अपना गाँव चुनें',
    selectVillage: 'गाँव चुनें',
    wardOptional: 'वार्ड / मोहल्ला (वैकल्पिक)',
    requestVillageToggle: 'गाँव सूची में नहीं है? जोड़ने का अनुरोध करें',
    householdTitle: 'घर का विवरण',
    householdPrompt: 'क्या आपका घर पहले से हल्ली संते में पंजीकृत है?',
    existingHousehold: 'मौजूदा घर से जुड़ें',
    newHousehold: 'नया घर पंजीकृत करें',
    searchPlaceholder: 'हाउसहोल्ड कोड या फ़ोन नंबर',
    searchBtn: 'खोजें',
    addressLabel: 'घर का पता',
    landmarkLabel: 'पहचान चिह्न',
    familyTitle: 'परिवार पंजीकरण',
    familyPrompt: 'क्या आप नया परिवार बना रहे हैं या किसी मौजूदा परिवार से जुड़ रहे हैं?',
    createFamily: 'नया परिवार बनाएँ',
    joinFamily: 'मौजूदा परिवार से जुड़ें',
    familyNameLabel: 'परिवार का नाम',
    memberCountLabel: 'परिवार के सदस्यों की संख्या',
    shgRefLabel: 'SHG / समूह संदर्भ (वैकल्पिक)',
    familyCodeLabel: 'परिवार कोड (HS-FAM-...)',
    relationshipLabel: 'मुख्य संपर्क से संबंध',
    submitRegistration: 'पंजीकरण जमा करें',
    pendingBanner: 'आपका परिवार पंजीकरण सत्यापन के अधीन है।',
    dashboardTitle: 'ग्रामीण डैशबोर्ड',
    discoverPools: 'सक्रिय पूल',
    myOrders: 'मेरे ऑर्डर',
    mySavings: 'मेरी बचत',
    familyDetails: 'परिवार विवरण',
    notifications: 'सूचनाएँ',
    pickupDelivery: 'पिकअप और डिलीवरी',
    voiceOrder: 'आवाज़ से ऑर्डर',
    joinPoolBtn: 'पूल में जुड़ें',
    shopPrice: 'स्थानीय दुकान मूल्य',
    expectedPrice: 'अपेक्षित पूल मूल्य',
    nextPrice: 'अगला मूल्य स्तर',
    remainingDemand: 'शेष मांग',
    familiesJoined: 'शामिल परिवार',
    totalSavings: 'कुल बचत',
    monthlySavings: 'मासिक बचत',
    completedOrders: 'पूर्ण ऑर्डर',
    verifierDashboard: 'सत्यापन पैनल',
    logout: 'लॉग आउट',
  },
  en: {
    brandTitle: 'Halli Santhe',
    welcomeTitle: 'Welcome to Halli Santhe',
    welcomeSubtitle: 'Pool your family’s daily essentials with neighbors to unlock wholesale prices.',
    chooseLanguage: 'Choose your language',
    continueBtn: 'Continue',
    backBtn: 'Back',
    mobileTitle: 'Mobile Number Verification',
    mobilePlaceholder: '10-digit mobile number',
    sendOtp: 'Send OTP',
    verifyOtp: 'Verify OTP',
    otpLabel: 'Enter 6-digit OTP',
    simulatedOtpNote: 'Hackathon Demo OTP:',
    alreadyRegisteredLink: 'Already registered? Login',
    newUserLink: 'New here? Register',
    loginTitle: 'Halli Santhe Login',
    profileTitle: 'Your Details',
    fullNameLabel: 'Full name',
    emailOptional: 'Email (optional)',
    villageTitle: 'Select Your Village',
    selectVillage: 'Choose a village',
    wardOptional: 'Ward / Area (optional)',
    requestVillageToggle: 'Village missing? Request to add village',
    householdTitle: 'Household Selection',
    householdPrompt: 'Does your family already have a registered household in Halli Santhe?',
    existingHousehold: 'Join existing household',
    newHousehold: 'Register new household',
    searchPlaceholder: 'Household code (HS-HH-...) or phone',
    searchBtn: 'Search',
    addressLabel: 'House address / location',
    landmarkLabel: 'Recognizable landmark',
    familyTitle: 'Family Registration',
    familyPrompt: 'Are you registering a new family or joining an existing family?',
    createFamily: 'Create new family',
    joinFamily: 'Join existing family',
    familyNameLabel: 'Family name',
    memberCountLabel: 'Number of family members',
    shgRefLabel: 'SHG / Community reference (optional)',
    familyCodeLabel: 'Family code (HS-FAM-...)',
    relationshipLabel: 'Relationship with primary contact',
    submitRegistration: 'Submit Registration',
    pendingBanner: 'Your family registration is under verification.',
    dashboardTitle: 'Villager Dashboard',
    discoverPools: 'Active Pools',
    myOrders: 'My Orders',
    mySavings: 'My Savings',
    familyDetails: 'Family Details',
    notifications: 'Notifications',
    pickupDelivery: 'Pickup & Delivery',
    voiceOrder: 'Order using voice',
    joinPoolBtn: 'Join Pool',
    shopPrice: 'Local shop price',
    expectedPrice: 'Current pooled price',
    nextPrice: 'Next tier price',
    remainingDemand: 'Remaining demand',
    familiesJoined: 'Families participating',
    totalSavings: 'Total savings',
    monthlySavings: 'This month',
    completedOrders: 'Completed orders',
    verifierDashboard: 'Verifier Console',
    logout: 'Logout',
  },
};
