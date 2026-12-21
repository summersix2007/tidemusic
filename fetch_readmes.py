import urllib.request, urllib.parse, json, os
base=os.path.dirname(os.path.abspath(__file__))
os.makedirs(base,exist_ok=True)
for name,pkg in [("netease","@neteasecloudmusicapienhanced/api"),("qq","@yakult-green-tea/qq-music-api")]:
    url="https://registry.npmjs.org/"+urllib.parse.quote(pkg,safe='')
    data=json.loads(urllib.request.urlopen(url,timeout=30).read().decode('utf-8'))
    latest=data['dist-tags']['latest']; v=data['versions'][latest]
    rd=v.get('readme') or data.get('readme','')
    if isinstance(rd,bytes): rd=rd.decode('utf-8','replace')
    open(os.path.join(base,name+'-api-README.md'),'w',encoding='utf-8').write(rd)
    print('===',name,latest,'readme chars',len(rd),'===')
    lines=rd.splitlines()
    for i,l in enumerate(lines):
        if any(k in l.lower() for k in ['qr','扫码','cookie','local','port','import','登录','会话','embed']):
            print(l[:220])
