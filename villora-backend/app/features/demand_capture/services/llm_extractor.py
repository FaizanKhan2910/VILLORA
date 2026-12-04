"""
LangChain + Groq Structured Query Extractor (`openai/gpt-oss-120b`).

Converts messy voice transcripts (Kannada, Hindi, English, or mixed) or
extracted image descriptions into structured `DemandExtractionResult` queries
for fast SQL/FTS5 search.
"""

import re
from typing import Any, Dict, List, Optional

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_groq import ChatGroq

from ..config import settings
from ..models import DemandExtractionResult, ExtractedDemandItem

# Number words in EN / KN / HI for deterministic fallback parsing
_WORD_NUMBERS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "ten": 10,
    "ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5, "ಹತ್ತು": 10,
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5, "दस": 10,
}


_ROMAN_KN = {"beku", "kodi", "ondu", "eradu", "mooru", "naalku", "aidu", "mattu", "enne", "enna", "bele", "akki", "sakkare", "saabunu", "gobbara", "namaskara"}
_ROMAN_HI = {"chahiye", "chaahiye", "aur", "tel", "chawal", "aata", "atta", "namaste", "bhaiya", "dijiye", "dena", "lena", "hatao", "karo"}


def _detect_lang_from_text(text: str) -> str:
    if any("\u0C80" <= ch <= "\u0CFF" for ch in text):
        return "kn"
    if any("\u0900" <= ch <= "\u097F" for ch in text):
        return "hi"
    words = set(re.findall(r"[a-zA-Z]+", text.lower()))
    if words & _ROMAN_KN:
        return "kn"
    if words & _ROMAN_HI:
        return "hi"
    return "en"


_NAV_ACTION_PHRASES = (
    "take me", "go to", "open ", "show me", "navigate", "bring me", "switch to",
    "le chalo", "leja", "kholo", "dikhao", "जाओ", "ले चलो", "खोलो", "दिखाओ",
    "ಕರೆದುಕೊಂಡು ಹೋಗು", "ಹೋಗು", "ತೆಗೆದು ತೋರಿಸು", "ತೋರಿಸು",
)

_NAV_ROUTE_RULES: list[tuple[tuple[str, ...], str]] = [
    (("farmer market", "farmers market", "farmer produce", "direct market", "mandi", "ರೈತ ಮಾರುಕಟ್ಟೆ", "किसान बाजार"), "/farmers-market"),
    (("farmer dashboard", "farmer portal"), "/farmer"),
    (("supplier", "wholesaler", "ಪೂರೈಕೆದಾರ", "सप्लायर"), "/supplier"),
    (("verifier", "shg", "captain", "leader", "ಕ್ಯಾಪ್ಟನ್", "लीडर"), "/verifier"),
    (("admin", "ಅಡ್ಮಿನ್", "एडमिन"), "/admin"),
    (("catalog", "catalogue", "products", "shop", "store", "market", "items", "ಕ್ಯಾಟಲಾಗ್", "ವಸ್ತುಗಳು", "अंगडी", "बाजार", "सामान"), "/catalog"),
    (("dashboard", "wallet", "savings", "my orders", "orders", "family", "cart", "guard", "card", "ಟೋಕ್ರಿ", "ಕಾರ್ಟ್", "ಡ್ಯಾಶ್", "वॉलेट", "टोकरी", "ऑर्डर"), "/dashboard"),
    (("pool", "ಗುಂಪು", "पूल"), "/pool/1"),
    (("register", "sign up", "signup", "ನೋಂದಣಿ", "रजिस्टर"), "/register"),
    (("login", "sign in", "signin", "ಲಾಗಿನ್", "लॉगिन"), "/login"),
    (("home", "3d", "map", "village", "ಮನೆ", "ನಕ್ಷೆ", "होम", "गाँव"), "/"),
]


def _detect_navigation_route(text: str) -> Optional[str]:
    """Detect explicit navigation commands (including common STT mishearings like 'guard'/'card' for 'cart')."""
    lower = text.strip().lower()
    if not lower:
        return None
    has_nav_verb = any(p in lower for p in _NAV_ACTION_PHRASES)
    # Also allow short direct destination utterances like "catalog", "dashboard", "my orders"
    is_short_dest = len(lower.split()) <= 3
    if not (has_nav_verb or is_short_dest):
        return None
    # Do not hijack "what is in my cart" or "add to cart"
    if any(k in lower for k in ("what is in", "in my cart", "add to", "remove", "clear", "confirm")):
        return None
    for keywords, route in _NAV_ROUTE_RULES:
        if any(kw in lower for kw in keywords):
            return route
    return None


def _fallback_parse(text: str) -> DemandExtractionResult:
    """Deterministic local parser used when GROQ_API_KEY is not set or as a safety net."""
    lang = _detect_lang_from_text(text)

    nav_route = _detect_navigation_route(text)
    if nav_route:
        return DemandExtractionResult(intent="navigate", items=[], navigate_to=nav_route, detected_language=lang)

    lower = text.strip().lower()
    if any(k in lower for k in ["remove everything", "clear cart", "clear all", "delete all", "cancel all", "सब हटा", "ಎಲ್ಲಾ ತೆಗೆ"]):
        return DemandExtractionResult(intent="clear_cart", items=[], detected_language=lang)
    if any(k in lower for k in ["what is in my cart", "in my cart", "cart mein", "cart total", "my cart", "show cart", "ಕಾರ್ಟ್‌ನಲ್ಲಿ", "ಟೋಕ್ರಿ", "टोकरी में"]):
        return DemandExtractionResult(intent="cart_query", items=[], detected_language=lang)
    if any(k in lower for k in ["tell me about", "about this", "iske baare", "explain this", "details", "ಇದರ ಬಗ್ಗೆ", "इसके बारे में"]):
        return DemandExtractionResult(intent="product_info", items=[], detected_language=lang)
    if any(k in lower for k in ["order them", "place order", "confirm order", "place my order", "order it", "book it", "ಆರ್ಡರ್ ಮಾಡಿ", "ऑर्डर कर", "पक्का कर"]):
        return DemandExtractionResult(intent="confirm_order", items=[], detected_language=lang)

    intent = "add"
    if any(k in lower for k in ["remove ", "delete ", "drop ", "ಹटाओ", "हटा ", "ತೆಗೆ"]):
        intent = "remove_item"
        text = re.sub(r"\b(remove|delete|drop|from cart|from the cart)\b", " ", text, flags=re.IGNORECASE)

    clauses = re.split(r"\s*(?:,|and|ಮತ್ತು|और|&)\s*", text.strip(), flags=re.IGNORECASE)
    items: List[ExtractedDemandItem] = []

    for clause in clauses:
        if not clause.strip():
            continue
        qty = 1.0
        qty_specified = False
        unit = None

        num_match = re.search(r"(\d+(?:\.\d+)?)", clause)
        if num_match:
            qty = float(num_match.group(1))
            qty_specified = True
        else:
            for word, val in _WORD_NUMBERS.items():
                if word in clause.lower():
                    qty = float(val)
                    qty_specified = True
                    break

        unit_match = re.search(
            r"\b(litre|liter|litres|l|kg|kilo|gram|g|packet|piece|bag|ಲೀಟರ್|ಕೆಜಿ|लीटर|किलो)\b",
            clause,
            flags=re.IGNORECASE,
        )
        if unit_match:
            unit = unit_match.group(1).lower()

        cleaned = re.sub(
            r"(\d+(?:\.\d+)?|\b(?:litre|liter|litres|kg|kilo|packet|piece|bag|ಲೀಟರ್|ಕೆಜಿ|ಮತ್ತು|लीटर|किलो|और)\b)",
            " ",
            clause,
            flags=re.IGNORECASE,
        )
        for w in _WORD_NUMBERS:
            cleaned = cleaned.replace(w, " ")
        cleaned = re.sub(r"\s+", " ", cleaned).strip()

        if cleaned:
            items.append(
                ExtractedDemandItem(
                    product_query=cleaned,
                    brand=None,
                    quantity=qty,
                    quantity_specified=qty_specified,
                    unit=unit,
                )
            )

    if not items and text.strip():
        items.append(ExtractedDemandItem(product_query=text.strip(), quantity=1.0))

    return DemandExtractionResult(intent=intent, items=items, detected_language=lang)


def extract_demand_query(
    raw_text: str,
    catalogue_brief: List[dict],
    context: Optional[Dict[str, Any]] = None,
) -> DemandExtractionResult:
    """
    Use LangChain ChatGroq (`openai/gpt-oss-120b`) with `with_structured_output`
    to parse user speech/image text into structured product queries.
    """
    if not raw_text.strip():
        return DemandExtractionResult(items=[], detected_language="en")

    # Fast-path deterministic navigation so voice commands like "take me to cart/catalog/dashboard" always execute
    nav_route = _detect_navigation_route(raw_text)
    if nav_route:
        return DemandExtractionResult(
            intent="navigate",
            items=[],
            navigate_to=nav_route,
            detected_language=_detect_lang_from_text(raw_text),
        )

    if not settings.groq_api_key:
        return _fallback_parse(raw_text)

    catalogue_lines = "\n".join(
        f"- {p['name_en']} | KN: {p['name_kn']} | HI: {p.get('name_hi', '')} | Brand: {p['brand']} | Unit: {p['unit']}"
        for p in catalogue_brief[:40]
    )

    ctx = context or {}
    ctx_lines = []
    if ctx.get("current_product"):
        cp = ctx["current_product"]
        ctx_lines.append(f"User is currently viewing product: {cp.get('name_en')} ({cp.get('brand', '')}, {cp.get('unit', '')}).")
    if ctx.get("last_discussed_product"):
        lp = ctx["last_discussed_product"]
        ctx_lines.append(f"Last discussed product: {lp.get('name_en')} ({lp.get('brand', '')}).")
    if ctx.get("current_category"):
        ctx_lines.append(f"User is browsing category: {ctx['current_category']}.")
    ctx_block = ("\nCurrent shopping context:\n" + "\n".join(ctx_lines) + "\n") if ctx_lines else ""

    system_prompt = (
        "You are Babaji, a warm, trustworthy rural village shopping companion for Villora / Halli Santhe. "
        "The user may speak or provide product photo text in Kannada, Hindi, English, or a mix. "
        "Set detected_language to 'kn' if the user spoke/wrote Kannada (including Romanized Kannada like 'beku', 'eradu', 'kodi', 'enne'), "
        "'hi' if Hindi (including Romanized Hindi like 'chahiye', 'aur', 'tel', 'do kilo', 'mere cart mein', 'iske baare mein'), or 'en' if English.\n"
        f"{ctx_block}"
        "First classify the user's intent:\n"
        "- 'cart_query': if the user asks what is in their cart, cart items, or cart total (e.g. 'Mere cart mein kya hai?', 'What is in my cart?', 'Total kitna hua?'). Return items=[].\n"
        "- 'product_info': if the user asks for details/explanation about the currently viewed or last discussed product (e.g. 'Babaji, iske baare mein batao', 'Tell me about this'). Extract the product if named, or return items=[] if referring to context.\n"
        "- 'confirm_order': if the user says to place/confirm the order (e.g. 'order them', 'place order', 'confirm', 'ಆರ್ಡರ್ ಮಾಡಿ', 'ऑर्डर करो'). Return items=[].\n"
        "- 'clear_cart': if the user says to remove everything / clear the cart (e.g. 'remove everything', 'clear cart', 'cancel all'). Return items=[].\n"
        "- 'remove_item': if the user says to remove/delete specific product(s) from the cart (e.g. 'remove sunflower oil'). Extract those product(s) in items.\n"
        "- 'navigate': if the user asks to go to, open, or be taken to a screen/page (e.g. 'take me to catalog', 'open my dashboard', 'go to wallet', 'show farmers market', 'take me to the cart/guard', 'go home'). Set navigate_to to one of: '/catalog', '/dashboard', '/farmers-market', '/pool/1', '/supplier', '/verifier', '/admin', '/login', '/register', '/'. Return items=[].\n"
        "- 'chat': if the user asks any general question, how-to (e.g. 'how do I login?', 'how does group buying work?'), greeting, filler, or thanks with NO specific product to add or remove. Return items=[].\n"
        "- 'add': if the user is requesting, searching, or adding product(s) (including contextual 'isse cart mein daal do' or 'do kilo add kar do'). Extract every requested product, its brand (set brand=null if not mentioned or visible), "
        "numeric quantity (set quantity=1.0 and quantity_specified=false if the user did NOT mention a quantity), and unit.\n"
        "Prefer matching product names to this known catalogue when possible, while preserving "
        "any new product name if it is not in the list:\n"
        f"{catalogue_lines}"
    )

    try:
        llm = ChatGroq(
            api_key=settings.groq_api_key,
            model=settings.groq_llm_model,
            temperature=0.0,
        )
        structured_llm = llm.with_structured_output(DemandExtractionResult)
        result = structured_llm.invoke(
            [
                SystemMessage(content=system_prompt),
                HumanMessage(content=raw_text),
            ]
        )
        if result is not None:
            # Ensure Romanized or script Kannada/Hindi is never mislabeled as English
            heuristic_lang = _detect_lang_from_text(raw_text)
            if result.detected_language == "en" and heuristic_lang in {"kn", "hi"}:
                result.detected_language = heuristic_lang
            return result
    except Exception:
        # Graceful fallback so demo/test never crashes on rate-limit or network hiccup
        pass

    return _fallback_parse(raw_text)


def build_voice_reply(
    lang: str,
    transcript: str,
    matches: list,
    unmatched: list,
    intent: str = "add",
    context: Optional[Dict[str, Any]] = None,
) -> str:
    """Build a natural spoken chatbot reply in English, Kannada, or Hindi."""
    ctx = context or {}
    if intent == "cart_query":
        cart_items = ctx.get("cart_items") or []
        if not cart_items:
            if lang == "kn":
                return "ನಿಮ್ಮ ಕಾರ್ಟ್ ಸದ್ಯಕ್ಕೆ ಖಾಲಿಯಾಗಿದೆ. ನಿಮಗೆ ಬೇಕಾದ ವಸ್ತುವನ್ನು ಹೇಳಿ."
            if lang == "hi":
                return "आपकी टोकरी अभी खाली है। बताएं आपको क्या चाहिए?"
            return "Your cart is currently empty. Tell me what you would like to add."
        total = sum(float(i.get("qty", 1)) * float(i.get("unit_price", 0)) for i in cart_items)
        summary_parts = [
            f"{i.get('qty', 1)} {i.get('unit', '')} {i.get('brand', '')} {i.get('name_en', '')}".strip()
            for i in cart_items
        ]
        joined_cart = ", ".join(summary_parts)
        if lang == "kn":
            return f"ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಲ್ಲಿ {joined_cart} ಇದೆ. ಒಟ್ಟು ಅಂದಾಜು {round(total, 2)} ರೂಪಾಯಿ."
        if lang == "hi":
            return f"आपकी टोकरी में {joined_cart} है। कुल अनुमानित राशि {round(total, 2)} रुपये है।"
        return f"In your cart you have {joined_cart}. Estimated total is {round(total, 2)} rupees."

    if intent == "product_info" and matches:
        p = matches[0].product
        price = p.pool.current_unit_price if p.pool else p.shop_price
        if lang == "kn":
            name = p.name_kn or p.name_en
            pool_note = f"ಈ ಪೂಲ್‌ನಲ್ಲಿ {p.pool.households_count} ಕುಟುಂಬಗಳು ಸೇರಿವೆ." if p.pool else ""
            return f"{p.brand} {name}: ಪ್ರತಿ {p.unit} ಗೆ {price} ರೂಪಾಯಿ (ಅಂಗಡಿ ಬೆಲೆ {p.shop_price} ರೂಪಾಯಿ). {pool_note} ಸೇರಿಸಬೇಕೆ?"
        if lang == "hi":
            name = p.name_hi or p.name_en
            pool_note = f"इस पूल में {p.pool.households_count} परिवार जुड़े हैं।" if p.pool else ""
            return f"{p.brand} {name}: {price} रुपये प्रति {p.unit} (दुकान कीमत {p.shop_price} रुपये)। {pool_note} क्या इसे टोकरी में डाल दूँ?"
        pool_note = f"{p.pool.households_count} families have joined this pool." if p.pool else ""
        return f"{p.brand} {p.name_en} is {price} rupees per {p.unit} (shop price {p.shop_price} rupees). {pool_note} Would you like me to add it to your cart?"

    if intent == "confirm_order":
        if lang == "kn":
            return "ನಿಮ್ಮ ಆರ್ಡರ್ ದೃಢೀಕರಿಸಲಾಗುತ್ತಿದೆ."
        if lang == "hi":
            return "आपका ऑर्डर पक्का किया जा रहा है।"
        return "Placing your order now."

    if intent == "navigate":
        if lang == "kn":
            return "ಈಗ ಅಲ್ಲಿಗೆ ಕರೆದೊಯ್ಯುತ್ತಿದ್ದೇನೆ."
        if lang == "hi":
            return "अभी आपको वहाँ ले जा रहा हूँ।"
        return "Taking you there now."

    if intent == "clear_cart":
        if lang == "kn":
            return "ನಿಮ್ಮ ಕಾರ್ಟ್‌ನಿಂದ ಎಲ್ಲಾ ವಸ್ತುಗಳನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ಹೊಸದಾಗಿ ಏನು ಬೇಕು ಹೇಳಿ."
        if lang == "hi":
            return "आपकी टोकरी से सारा सामान हटा दिया गया है। अब बताएं क्या चाहिए।"
        return "Cleared everything from your cart. Tell me what you would like to add."

    if intent == "remove_item":
        if matches:
            names = ", ".join(m.product.name_en for m in matches)
            if lang == "kn":
                return f"{names} ಅನ್ನು ಕಾರ್ಟ್‌ನಿಂದ ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ಇನ್ನೇನು ಬೇಕು?"
            if lang == "hi":
                return f"{names} को टोकरी से हटा दिया गया है। और क्या चाहिए?"
            return f"Removed {names} from your cart. What else do you need?"
        if lang == "kn":
            return "ಯಾವ ವಸ್ತುವನ್ನು ತೆಗೆಯಬೇಕು ಎಂದು ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ."
        if lang == "hi":
            return "कृपया फिर से बताएं कि कौन सा सामान हटाना है।"
        return "Please tell me which item you want to remove from your cart."

    if matches:
        parts = []
        for m in matches:
            p = m.product
            price = p.pool.current_unit_price if p.pool else p.shop_price
            if lang == "kn":
                name = p.name_kn or p.name_en
                pool_note = f"{p.pool.households_count} ಕುಟುಂಬಗಳು ಸೇರಿವೆ." if p.pool else ""
                parts.append(f"{m.requested_qty} {p.unit} {p.brand} {name}, ಬೆಲೆ {price} ರೂಪಾಯಿ. {pool_note}")
            elif lang == "hi":
                name = p.name_hi or p.name_en
                pool_note = f"{p.pool.households_count} परिवार जुड़े हैं।" if p.pool else ""
                parts.append(f"{m.requested_qty} {p.unit} {p.brand} {name}, कीमत {price} रुपये। {pool_note}")
            else:
                pool_note = f"with {p.pool.households_count} families in the pool." if p.pool else "."
                parts.append(f"{m.requested_qty} {p.unit} {p.brand} {p.name_en} at {price} rupees per {p.unit} {pool_note}")

        joined = " ".join(parts)
        if lang == "kn":
            return f"ನಿಮ್ಮ ಆರ್ಡರ್: {joined} ದೃಢೀಕರಿಸಲು ಹಸಿರು ಟಿಕ್ ಒತ್ತಿರಿ."
        if lang == "hi":
            return f"आपका ऑर्डर: {joined} पक्का करने के लिए हरा टिक दबाएं।"
        return f"I found {joined} Tap the green tick to confirm your order."

    if unmatched:
        # If the user asked a full conversational question (e.g. 5+ words) and nothing matched,
        # answer naturally with ChatGroq instead of echoing the whole sentence as a missing product.
        if settings.groq_api_key and len(transcript.split()) >= 5:
            intent = "chat"
        else:
            missing = ", ".join(unmatched)
            if lang == "kn":
                return f"{missing} ಪಟ್ಟಿಯಲ್ಲಿ ಸಿಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೊಮ್ಮೆ ಹೇಳಿ ಅಥವಾ ಕೆಳಗಿನ ವಸ್ತುವನ್ನು ಟ್ಯಾಪ್ ಮಾಡಿ."
            if lang == "hi":
                return f"{missing} सूची में नहीं मिला। कृपया फिर से बोलें या नीचे से चुनें।"
            return f"I could not find {missing} in the catalogue. Please try speaking again or tap a product below."

    # Conversational / general question: use ChatGroq to answer naturally in the user's language
    if settings.groq_api_key and transcript.strip():
        try:
            llm = ChatGroq(
                api_key=settings.groq_api_key,
                model=settings.groq_llm_model,
                temperature=0.3,
            )
            lang_name = "Kannada" if lang == "kn" else "Hindi" if lang == "hi" else "English"
            cur_prod = ctx.get("current_product")
            prod_note = f"User is currently viewing: {cur_prod.get('name_en')}." if isinstance(cur_prod, dict) and cur_prod.get("name_en") else ""
            cart_note = f"User has {len(ctx.get('cart_items') or [])} item(s) in cart."
            sys_msg = (
                f"You are Babaji, a warm, wise, helpful rural village shopping companion on Villora (Halli Santhe). "
                f"Reply concisely (1-3 short sentences) in {lang_name} (matching the user's language/script). "
                f"Never invent prices or fake orders. {prod_note} {cart_note}"
            )
            resp = llm.invoke([SystemMessage(content=sys_msg), HumanMessage(content=transcript)])
            content = getattr(resp, "content", "")
            if isinstance(content, str) and content.strip():
                return content.strip()
        except Exception:
            pass

    if lang == "kn":
        return "ನಮಸ್ಕಾರ! ನಿಮಗೆ ಬೇಕಾದ ವಸ್ತು ಮತ್ತು ಪ್ರಮಾಣವನ್ನು ಹೇಳಿ, ಉದಾಹರಣೆಗೆ 5 ಕೆಜಿ ಅಕ್ಕಿ."
    if lang == "hi":
        return "नमस्ते! कृपया बताएं कि आपको कौन सा सामान और कितनी मात्रा में चाहिए, जैसे 5 किलो चावल।"
    return "Hello! Tell me what product and quantity you need, for example 5 kg rice or 2 litre sunflower oil."
