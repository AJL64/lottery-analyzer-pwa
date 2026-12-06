import csv, io, os, re, tempfile
from pathlib import Path
from datetime import datetime, date

TARGET = Path('lottery_history.csv')
START = date(2011,3,5)

def read(raw):
    for enc in ('utf-8-sig','cp1255'):
        try:
            rows = list(csv.reader(io.StringIO(raw.decode(enc))))
            if rows and rows[0][:9] == ['הגרלה','תאריך','1','2','3','4','5','6','המספר החזק/נוסף']:
                return rows[0], [r for r in rows[1:] if any(r)]
        except UnicodeError: pass
    raise ValueError('Unexpected CSV header or encoding')

def key(r):
    return datetime.strptime(r[1],'%d/%m/%Y').date(), int(r[0])

def merge(old, incoming):
    header, rows = read(old)
    _, fresh = read(incoming)
    existing = {key(r):r for r in rows}
    latest = max(existing)
    additions = []
    ids = {int(r[0]):key(r) for r in rows if key(r)[0]>=START}
    for r in fresh:
        k = key(r)
        if k[0]<START: continue
        nums = list(map(int,r[2:8])); strong = int(r[8])
        if len(set(nums))!=6 or not all(1<=n<=37 for n in nums) or not 1<=strong<=7 or k[0]>date.today():
            raise ValueError(f'Invalid draw {k}')
        if k in existing:
            prev=existing[k]
            if sorted(map(int,prev[2:8]))!=sorted(nums) or int(prev[8])!=strong: raise ValueError(f'Conflicting draw {k}')
            continue
        if k[1] in ids: raise ValueError(f'Conflicting draw ID {k}')
        ids[k[1]]=k; existing[k]=r; additions.append(r)
    if not fresh or max(map(key,fresh))<latest: raise ValueError('Source archive older than local history')
    if not additions: return old,0
    new_ids=sorted(int(r[0]) for r in additions if key(r)>latest)
    if new_ids and new_ids!=list(range(latest[1]+1,new_ids[-1]+1)): raise ValueError('Missing intermediate draws; refusing partial update')
    out=io.StringIO(newline=''); w=csv.writer(out); w.writerow(header)
    w.writerows((r+['']*len(header))[:len(header)] for r in sorted(existing.values(),key=key,reverse=True))
    return out.getvalue().encode('cp1255'),len(additions)

def download():
    import urllib.request

    url = "https://www.pais.co.il/Lotto/lotto_resultsDownload.aspx"

    print("Downloading lottery CSV from Mifal HaPais...", flush=True)

    request = urllib.request.Request(
        url,
        headers={"User-Agent": "LotteryAnalyzer/1.1.4"}
    )

    with urllib.request.urlopen(request, timeout=60) as response:
        raw = response.read()

    print(f"Downloaded {len(raw):,} bytes", flush=True)

    if len(raw) < 1000:
        raise RuntimeError("Downloaded file is unexpectedly small")

    if raw.lstrip().lower().startswith((b"<html", b"<!doctype")):
        raise RuntimeError("Received HTML instead of CSV")

    return raw

if __name__=='__main__':
    import sys
    raw=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else download()
    result,n=merge(TARGET.read_bytes(),raw)
    if n:
        tmp=TARGET.with_suffix('.tmp'); tmp.write_bytes(result); os.replace(tmp,TARGET)
    print(f'Added {n} draws')
