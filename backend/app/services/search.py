import re
from functools import lru_cache

from rapidfuzz.fuzz import ratio
from sklearn.feature_extraction.text import TfidfVectorizer

from .ingest import tokens

SYNONYMS = {
    "demographic": "demographics",
    "dad": "father",
    "mom": "mother",
    "behaviour": "behavior",
    "educator": "teacher",
    "sex": "gender",
    "schooling": "education",
    "background": "demographics",
    "information": "demographics",
    "completely": "",
}
TOPICS = {
    "cbcl": {"child", "behavior", "checklist"},
    "brief": {"executive", "function", "behavior", "rating", "inventory"},
    "father": {"caregiver", "parent", "parenting"},
    "mother": {"caregiver", "parent", "parenting"},
}
STOP = set(
    "find everything related to show all variables variable with that have has containing contain only are is the at and of for me please data records respondent".split()
)


@lru_cache(maxsize=8)
def index(documents):
    vectorizer = TfidfVectorizer(token_pattern=r"(?u)\b\w+\b")
    matrix = vectorizer.fit_transform(documents)
    return vectorizer, matrix


def search(profiles, query="", filters=None):
    filters = dict(filters or {})
    normalized = " ".join(tokens(query))
    if re.search(r"\b(empty|all na|only na|only missing)\b", normalized):
        filters["availability"] = "empty"
    elif re.search(r"\b(with data|have data|has data|non missing)\b", normalized):
        filters["availability"] = "with_data"
    wave = re.search(r"\b(age|wave|visit|year|month|time|t)\s*(\d+)\b", normalized)
    if wave:
        filters["wave"] = wave.group(0)
        normalized = normalized.replace(wave.group(0), "")
    raw_terms = [t for t in normalized.split() if t not in STOP | {"empty", "na", "missing", "non"}]
    terms = [SYNONYMS.get(t, t) for t in raw_terms if SYNONYMS.get(t, t)]
    documents = tuple(
        " ".join(p["tokens"]) + " " + str(p.get("label") or "") + " " + p["category"] for p in profiles
    )
    scores = [0.0] * len(profiles)
    if terms and documents:
        vectorizer, matrix = index(documents)
        scores = (matrix @ vectorizer.transform([" ".join(terms)]).T).toarray().ravel().tolist()
    results = []
    for i, p in enumerate(profiles):
        if any(
            filters.get(k) and p.get(k) != filters[k]
            for k in ("category", "wave", "respondent", "dtype", "sheet")
        ):
            continue
        availability = filters.get("availability")
        if (
            availability == "with_data"
            and not p["non_missing"]
            or availability in ("empty", "complete", "partial")
            and p["status"] != availability
        ):
            continue
        if (
            not float(filters.get("missing_min", 0))
            <= p["missing_percent"]
            <= float(filters.get("missing_max", 100))
        ):
            continue
        searchable = tokens(" ".join([p["name"], p["category"], p.get("label") or ""]))
        searchable = [SYNONYMS.get(t, t) for t in searchable]
        exact = p["name"] == query.strip()
        insensitive = p["name"].casefold() == query.strip().casefold()
        direct = terms and all(any(t in word for word in searchable) for t in terms)
        fuzzy = terms and all(max((ratio(t, word) for word in searchable), default=0) >= 74 for t in terms)
        abbreviation = "".join(t[0] for t in p["tokens"] if not t.isdigit()) == "".join(terms)
        topic_words = set(searchable)
        for keyword, aliases in TOPICS.items():
            if keyword in searchable:
                topic_words.update(aliases)
        topic_related = terms and all(t in topic_words for t in terms)
        if exact or insensitive:
            match, score, explanation = (
                ("exact" if exact else "case-insensitive"),
                1.0,
                ("Exact original name." if exact else "Name matches with case differences; not case-exact."),
            )
        elif direct:
            match, score, explanation = (
                "keyword",
                0.9,
                "All query terms occur in the name, category or documented label.",
            )
        elif topic_related:
            match, score, explanation = (
                "related",
                0.75,
                "Related topic inferred from a common abbreviation or respondent name; verify using a codebook.",
            )
        elif fuzzy or abbreviation:
            match, score, explanation = (
                "related",
                0.7,
                "Similar spelling or abbreviation. Meaning requires verification.",
            )
        elif scores[i] >= 0.24:
            match, score, explanation = (
                "related",
                scores[i],
                "TF-IDF token similarity; this is not proof of meaning.",
            )
        elif not terms:
            match, score, explanation = "filter", 0.0, "Matches the requested metadata filters."
        else:
            continue
        if filters.get("match_type") and filters["match_type"] != match:
            continue
        results.append({**p, "match_type": match, "score": round(score, 4), "explanation": explanation})
    return sorted(results, key=lambda p: (-p["score"], p["position"])), filters


def expand_names(text):
    names = []
    for name in re.split(r"[\n,;]+", text):
        name = name.strip()
        if not name:
            continue
        match = re.fullmatch(r"(.*?)(\d+(?:/\d+)+)", name)
        names.extend([match[1] + n for n in match[2].split("/")] if match else [name])
    return list(dict.fromkeys(names))
