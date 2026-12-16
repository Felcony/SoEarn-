"""Collect every fixed English UI string in src/ into src/i18n/en.json (and a copy for the function).
Only strings in this list are ever translated, so user posts and names are never sent out."""
import re, json, glob
S=set()
def ok(t):
    t=re.sub(r"\s+"," ",t).strip()
    if len(t)<2 or len(t)>200: return None
    if not re.search(r"[A-Za-z]{2}",t): return None
    if re.search(r"&&|\|\||\?\.|\b(return|const|async|await|function|useState|null|undefined)\b|\w\(|[\[\]`\x22]|^[(%]",t): return None
    if re.search(r"[{}<>=;\\]|\$\{|=>|^https?:|^[./@#]|\.(tsx?|png|svg|json)$",t): return None
    if re.match(r"^[a-z0-9]+([-_:/\[\]\.][a-z0-9\[\]%]+)+( [a-z0-9\-_:/\[\]\.%]+)*$",t): return None  # class names / ids
    if re.match(r"^[a-z][a-zA-Z0-9]*$",t) and len(t)<14 and t==t.lower(): return None  # lone identifier-like words (kind names)
    return t
for f in glob.glob("src/**/*.tsx",recursive=True):
    if f.startswith("src/components/ui/"): continue
    src=open(f).read()
    # JSX text between tags
    for m in re.finditer(r">([^<>{}]+)<",src):
        t=ok(m.group(1)); 
        if t: S.add(t)
    # JSX text before/after an expression, e.g. >Lv {n}</
    for m in re.finditer(r">([^<>{}]+)\{",src):
        t=ok(m.group(1)); 
        if t: S.add(t)
    for m in re.finditer(r"\}([^<>{}]+)<",src):
        t=ok(m.group(1)); 
        if t: S.add(t)
    # string attributes and common literals
    for m in re.finditer(r'(?:placeholder|aria-label|title|label|alt|description|message|text)\s*[=:]\s*"([^"\n]+)"',src):
        t=ok(m.group(1)); 
        if t: S.add(t)
    for m in re.finditer(r'toast\.(?:success|error|info|message|warning)\(\s*"([^"\n]+)"',src):
        t=ok(m.group(1)); 
        if t: S.add(t)
    # plain "Capitalised sentence" literals (labels in arrays/objects)
    for m in re.finditer(r'"([A-Z][^"\n]{2,120})"',src):
        t=ok(m.group(1))
        if t and (" " in t or t[0].isupper()) and not re.search(r"^[A-Z_]+$",t): S.add(t)
    for m in re.finditer(r"'([A-Z][^'\n]{2,120})'",src):
        t=ok(m.group(1))
        if t and " " in t: S.add(t)
out=sorted(S)
json.dump(out,open("src/i18n/en.json","w"),ensure_ascii=False,indent=0)
json.dump(out,open("functions/earn/en.json","w"),ensure_ascii=False)
print(len(out))
