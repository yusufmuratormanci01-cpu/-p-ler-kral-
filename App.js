import React, { useEffect, useState } from 'react';
import { Alert, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

const ROOTS_KEY = 'ck_roots_v1';
const HISTORY_KEY = 'ck_history_v1';
const fmt = n => {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const u = ['B','KB','MB','GB','TB']; const i = Math.min(Math.floor(Math.log(n)/Math.log(1024)),4);
  return (n/Math.pow(1024,i)).toFixed(i === 0 ? 0 : 1) + ' ' + u[i];
};
const dateText = d => d ? new Date(d).toLocaleString('tr-TR') : 'Henüz temizlik yapılmadı';

function Mascot() {
  return <Svg width="128" height="142" viewBox="0 0 128 142">
    <Ellipse cx="65" cy="132" rx="43" ry="7" fill="#163B36" opacity=".16"/>
    <Path d="M43 69 L29 119 Q28 127 39 129 L48 128 L58 79" fill="#E9A34D" stroke="#6C482C" strokeWidth="2"/>
    <Path d="M74 72 L83 120 Q84 128 96 126 L103 121 L91 69" fill="#E9A34D" stroke="#6C482C" strokeWidth="2"/>
    <Path d="M32 119 L52 119 L54 132 L28 132 Z M82 119 L103 117 L110 132 L83 132 Z" fill="#314D65"/>
    <Path d="M36 55 Q39 42 63 42 Q87 42 92 57 L87 91 Q65 106 42 90 Z" fill="#28A88B" stroke="#126A5C" strokeWidth="2"/>
    <Path d="M40 65 Q63 76 88 64" stroke="#B5F2D8" strokeWidth="3" fill="none" opacity=".8"/>
    <Path d="M51 44 Q51 27 65 27 Q80 27 80 44" fill="#E7B17C" stroke="#80552F" strokeWidth="2"/>
    <Path d="M43 32 Q45 13 65 13 Q85 13 87 32 L83 39 Q64 31 47 40 Z" fill="#F2B544" stroke="#9B6B20" strokeWidth="2"/>
    <Path d="M39 34 Q62 28 91 36 Q79 43 54 40 Z" fill="#D9902C" stroke="#9B6B20" strokeWidth="2"/>
    <Path d="M89 73 L105 96" stroke="#9A6634" strokeWidth="5" strokeLinecap="round"/>
    <Path d="M104 96 L116 123" stroke="#9A6634" strokeWidth="4" strokeLinecap="round"/>
    <Path d="M107 118 Q117 114 121 123 L115 132 L99 130 Z" fill="#F4C34E" stroke="#9A6C20" strokeWidth="2"/>
    <Path d="M33 76 L19 94" stroke="#E7B17C" strokeWidth="8" strokeLinecap="round"/>
    <Path d="M19 94 L12 103" stroke="#E7B17C" strokeWidth="7" strokeLinecap="round"/>
    <Path d="M5 103 L24 103 L20 116 L8 116 Z" fill="#56B9DD" stroke="#267E9E" strokeWidth="2"/>
    <Path d="M7 117 L22 117" stroke="#267E9E" strokeWidth="2"/>
    <Circle cx="16" cy="20" r="3" fill="#FFD35A"/><Circle cx="107" cy="48" r="3" fill="#FF8B75"/>
  </Svg>;
}

function StatCard({label,value,sub,colors,icon}) {
  return <LinearGradient colors={colors} style={styles.statCard}>
    <Text style={styles.statIcon}>{icon}</Text>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statSub}>{sub}</Text>
  </LinearGradient>;
}

export default function App() {
  const [roots,setRoots] = useState([]);
  const [files,setFiles] = useState([]);
  const [candidates,setCandidates] = useState([]);
  const [history,setHistory] = useState([]);
  const [busy,setBusy] = useState(false);
  const [scanned,setScanned] = useState(false);
  const [status,setStatus] = useState('Temizliğe hazırız!');
  const [total,setTotal] = useState(0);
  const [free,setFree] = useState(0);
  const [lastClean,setLastClean] = useState(null);
  const [now,setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    (async()=>{
      try {
        const savedRoots = JSON.parse((await AsyncStorage.getItem(ROOTS_KEY)) || '[]');
        const savedHistory = JSON.parse((await AsyncStorage.getItem(HISTORY_KEY)) || '[]');
        setRoots(savedRoots); setHistory(savedHistory);
        if (savedHistory[0]) setLastClean(savedHistory[0].date);
        const t = await FileSystem.getTotalDiskCapacityAsync().catch(()=>0);
        const f = await FileSystem.getFreeDiskStorageAsync().catch(()=>0);
        setTotal(t || 0); setFree(f || 0);
      } catch(e) { setStatus('Depolama bilgisi okunamadı.'); }
    })();
  },[]);

  const used = Math.max(0,total-free);
  const progress = total ? Math.min(1,used/total) : 0;
  const candidateBytes = candidates.reduce((s,f)=>s+(f.size||0),0);

  async function chooseFolder() {
    try {
      const res = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!res.granted) { setStatus('Klasör izni verilmedi.'); return; }
      const name = decodeURIComponent(res.directoryUri.split('%2F').pop() || 'Seçilen klasör');
      const next = [...roots.filter(r=>r.uri!==res.directoryUri),{uri:res.directoryUri,name:name || 'Seçilen klasör'}];
      setRoots(next); await AsyncStorage.setItem(ROOTS_KEY,JSON.stringify(next));
      setScanned(false); setCandidates([]); setStatus('Klasör eklendi. Şimdi tarayabilirsin.');
    } catch(e) { Alert.alert('Klasör seçilemedi',String(e.message||e)); }
  }

  async function scan() {
    if (!roots.length) { Alert.alert('Önce klasör seç','Atölye360 çalışma klasörünü Android klasör seçicisinden ekle.'); return; }
    setBusy(true); setStatus('Dosyalar inceleniyor…'); setScanned(false);
    try {
      const found=[];
      async function walk(uri, rel, depth) {
        if (depth>12 || found.length>12000) return;
        let children=[];
        try { children=await FileSystem.StorageAccessFramework.readDirectoryAsync(uri); } catch(e) { return; }
        for (const child of children) {
          let info={}; try { info=await FileSystem.getInfoAsync(child); } catch(e) {}
          const name=decodeURIComponent(child.split('%2F').pop()||child.split('/').pop()||'Dosya');
          const path=rel ? rel+'/'+name : name;
          if (info.isDirectory) { await walk(child,path,depth+1); }
          else {
            found.push({uri:child,name,path,size:info.size||0,modified:info.modificationTime||0,root:uri,project:(path.split('/').find(part=>/^mxt[a-z0-9]+$/i.test(part)) || path.split('/')[0] || 'Genel')});
          }
        }
      }
      for (const root of roots) await walk(root.uri,'',0);
      const byProject = new Map();
      for (const f of found) {
        if (!byProject.has(f.project)) byProject.set(f.project,[]);
        byProject.get(f.project).push(f);
      }
      const keep = new Set();
      for (const group of byProject.values()) {
        const apks=group.filter(f=>/\.apk$/i.test(f.name));
        if (apks.length) keep.add([...apks].sort((a,b)=>b.modified-a.modified)[0].uri);
        const updates=group.filter(f=>/\.(zip|aab|tar|gz)$/i.test(f.name) && /(update|guncelle|yedek|backup|release|build|apk)/i.test(f.name));
        if (updates.length) keep.add([...updates].sort((a,b)=>b.modified-a.modified)[0].uri);
      }
      const trash=[];
      for (const f of found) {
        const ext=f.name.toLowerCase().split('.').pop();
        const isApk=ext==='apk';
        const isArchive=['zip','aab','tar','gz'].includes(ext) && /(update|guncelle|yedek|backup|release|build|apk)/i.test(f.name);
        const isScreenshot=['png','jpg','jpeg','webp'].includes(ext) && /(screenshot|screen_shot|ekran.?g.r.nt.s.|screenshot_|img_\d{8})/i.test(f.name);
        if ((isApk || isArchive) && !keep.has(f.uri)) trash.push({...f,reason:isApk?'Eski APK': 'Eski yedek / güncelleme paketi'});
        else if (isScreenshot) trash.push({...f,reason:'Ekran görüntüsü'});
      }
      trash.sort((a,b)=>b.size-a.size);
      setFiles(found); setCandidates(trash); setScanned(true);
      setStatus(found.length+' dosya incelendi · '+trash.length+' temizleme adayı bulundu.');
      const t=await FileSystem.getTotalDiskCapacityAsync().catch(()=>total);
      const fr=await FileSystem.getFreeDiskStorageAsync().catch(()=>free);
      if(t) setTotal(t); if(fr) setFree(fr);
    } catch(e) { setStatus('Tarama tamamlanamadı: '+String(e.message||e)); }
    finally { setBusy(false); }
  }

  function confirmClean() {
    if (!candidates.length) { Alert.alert('Temizlenecek dosya yok','Koruma kurallarına göre silinebilir dosya bulunmadı.'); return; }
    Alert.alert('Kalıcı silme onayı',candidates.length+' dosya ('+fmt(candidateBytes)+') çöp kutusu olmadan kalıcı olarak silinecek. Bu işlem geri alınamaz.',[
      {text:'Vazgeç',style:'cancel'},
      {text:'Kalıcı olarak sil',style:'destructive',onPress:doClean}
    ]);
  }

  async function doClean() {
    setBusy(true); setStatus('Dosyalar kalıcı olarak siliniyor…');
    let count=0,bytes=0,errors=0;
    for (const f of candidates) {
      try { await FileSystem.StorageAccessFramework.deleteAsync(f.uri); count++; bytes+=f.size||0; }
      catch(e) { errors++; }
    }
    const entry={date:new Date().toISOString(),count,bytes,errors};
    const next=[entry,...history].slice(0,30);
    setHistory(next); setLastClean(entry.date); await AsyncStorage.setItem(HISTORY_KEY,JSON.stringify(next));
    setCandidates([]); setScanned(false);
    const t=await FileSystem.getTotalDiskCapacityAsync().catch(()=>total);
    const fr=await FileSystem.getFreeDiskStorageAsync().catch(()=>free);
    if(t) setTotal(t); if(fr) setFree(fr);
    setStatus(count+' dosya kalıcı silindi · '+fmt(bytes)+' alan kazanıldı'+(errors?' · '+errors+' hata':'')+'.');
    setBusy(false);
    Alert.alert('Temizlik tamamlandı','Silinen: '+count+' dosya\nKazanılan alan: '+fmt(bytes)+(errors?'\nSilinemeyen: '+errors:''));
  }

  const recent = history[0];
  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FFF9EF"/>
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <View style={styles.topline}>
        <View><Text style={styles.brandSmall}>ATÖLYE360 • AKILLI DEPO</Text><Text style={styles.brand}>Çöpçüler Kralı</Text></View>
        <View style={styles.crown}><Text style={{fontSize:22}}>👑</Text></View>
      </View>
      <LinearGradient colors={['#FFF0B9','#FFE0A3','#FFD3C4']} style={styles.hero}>
        <View style={{flex:1}}>
          <Text style={styles.heroKicker}>DEPOYA NEFES ALDIR!</Text>
          <Text style={styles.heroTitle}>Fazlalıkları süpür, alanı kazan.</Text>
          <Text style={styles.heroSub}>Son APK'ların güvende. Kral iş başında!</Text>
        </View>
        <Mascot/>
        <View style={styles.sparkle}><Text>✦</Text></View>
      </LinearGradient>

      <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Depo durumu</Text><Text style={styles.live}>● CANLI</Text></View>
      <View style={styles.storageCard}>
        <View style={styles.storageTop}><Text style={styles.storageLabel}>Telefon depolaması</Text><Text style={styles.storagePercent}>{Math.round(progress*100)}% dolu</Text></View>
        <View style={styles.bar}><View style={[styles.barFill,{width:(progress*100)+'%'}]}/></View>
        <View style={styles.storageNumbers}>
          <View><Text style={styles.muted}>Toplam</Text><Text style={styles.number}>{fmt(total)}</Text></View>
          <View><Text style={styles.muted}>Kullanılan</Text><Text style={styles.number}>{fmt(used)}</Text></View>
          <View><Text style={styles.muted}>Boş alan</Text><Text style={styles.number}>{fmt(free)}</Text></View>
        </View>
      </View>

      <View style={styles.grid}>
        <StatCard label="Silme adayları" value={String(candidates.length)} sub="dosya bulundu" colors={['#EF8B70','#E95F76']} icon="🧹"/>
        <StatCard label="Kazanılacak alan" value={fmt(candidateBytes)} sub="kalıcı temizlikte" colors={['#5BC6B1','#229F91']} icon="✨"/>
      </View>
      <View style={styles.grid}>
        <StatCard label="Son temizlik" value={recent?fmt(recent.bytes):'—'} sub={recent?dateText(recent.date):'Henüz yapılmadı'} colors={['#8F9FEA','#6574CE']} icon="🏅"/>
        <StatCard label="Silinen dosya" value={recent?String(recent.count):'0'} sub="son temizlikte" colors={['#F4BE58','#E99B37']} icon="🗑️"/>
      </View>

      <View style={styles.sectionHead}><Text style={styles.sectionTitle}>Temizlik merkezi</Text><Text style={styles.muted}>{roots.length} klasör bağlı</Text></View>
      <TouchableOpacity style={styles.secondaryButton} onPress={chooseFolder} disabled={busy}>
        <Text style={styles.secondaryIcon}>＋</Text><View style={{flex:1}}><Text style={styles.secondaryTitle}>Klasör ekle</Text><Text style={styles.secondarySub}>Atölye360 veya ekran görüntüsü klasörü seç</Text></View><Text style={styles.arrow}>›</Text>
      </TouchableOpacity>
      {roots.map((r,i)=><View key={r.uri} style={styles.rootPill}><Text style={{fontSize:16}}>📁</Text><Text numberOfLines={1} style={styles.rootName}>{r.name}</Text><TouchableOpacity onPress={async()=>{const n=roots.filter(x=>x.uri!==r.uri);setRoots(n);await AsyncStorage.setItem(ROOTS_KEY,JSON.stringify(n));setScanned(false);setCandidates([]);}}><Text style={styles.remove}>Kaldır</Text></TouchableOpacity></View>)}

      <TouchableOpacity onPress={scan} disabled={busy} activeOpacity={.85}>
        <LinearGradient colors={['#2AB99B','#15957F']} style={styles.scanButton}>
          {busy?<ActivityIndicator color="#fff"/>:<Text style={styles.buttonEmoji}>🔎</Text>}
          <View style={{flex:1}}><Text style={styles.scanTitle}>{busy?'İŞLEM YAPILIYOR…':'DEPOYU TARA'}</Text><Text style={styles.scanSub}>Güvenli temizlik adaylarını bul</Text></View><Text style={styles.buttonArrow}>›</Text>
        </LinearGradient>
      </TouchableOpacity>

      {scanned && <View style={styles.resultCard}>
        <View style={styles.resultHeader}><Text style={styles.resultTitle}>Temizlik listesi</Text><Text style={styles.resultCount}>{candidates.length} dosya</Text></View>
        {candidates.length===0?<Text style={styles.empty}>Harika! Koruma kurallarına göre silinecek dosya bulunmadı.</Text>:candidates.slice(0,12).map((f,i)=><View key={f.uri} style={styles.fileRow}><View style={styles.fileDot}/><View style={{flex:1}}><Text numberOfLines={1} style={styles.fileName}>{f.name}</Text><Text numberOfLines={1} style={styles.fileReason}>{f.reason} · {f.project}</Text></View><Text style={styles.fileSize}>{fmt(f.size)}</Text></View>)}
        {candidates.length>12&&<Text style={styles.more}>+ {candidates.length-12} dosya daha</Text>}
        <TouchableOpacity onPress={confirmClean} disabled={busy||!candidates.length}>
          <LinearGradient colors={candidates.length?['#F36C62','#D94B63']:['#B8C2C2','#9DAAAA']} style={styles.deleteButton}><Text style={styles.deleteText}>🗑  KALICI OLARAK TEMİZLE</Text></LinearGradient>
        </TouchableOpacity>
        <Text style={styles.warning}>⚠️ Çöp kutusu yok. Onay sonrası dosyalar geri getirilemez.</Text>
      </View>}

      <View style={styles.activityCard}>
        <Text style={styles.sectionTitle}>İşlem paneli</Text>
        <View style={styles.activityLine}><View style={styles.activityDot}/><Text style={styles.activityText}>{status}</Text></View>
        <Text style={styles.lastClean}>En son temizlik: {dateText(lastClean)}</Text>
        <Text style={styles.clock}>🕒 {now.toLocaleString('tr-TR')}</Text>
      </View>

      <View style={styles.footer}><Text style={styles.footerText}>Süpürge bizde, alan sende. 👑</Text><Text style={styles.footerSub}>Çöpçüler Kralı • v1.0.0</Text></View>
    </ScrollView>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
 safe:{flex:1,backgroundColor:'#FFF9EF'},container:{padding:18,paddingBottom:34},
 topline:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:16},
 brandSmall:{fontSize:10,fontWeight:'900',letterSpacing:1.6,color:'#15957F'},brand:{fontSize:27,fontWeight:'900',color:'#243C3A',letterSpacing:-.8},
 crown:{width:46,height:46,borderRadius:16,backgroundColor:'#FFE4A1',alignItems:'center',justifyContent:'center'},
 hero:{borderRadius:25,padding:17,flexDirection:'row',alignItems:'center',minHeight:165,overflow:'hidden',marginBottom:22},
 heroKicker:{fontSize:10,fontWeight:'900',letterSpacing:1.5,color:'#A65E32',marginBottom:7},heroTitle:{fontSize:22,lineHeight:27,fontWeight:'900',color:'#3D4338',maxWidth:185},heroSub:{fontSize:11,color:'#775D4D',marginTop:8,maxWidth:180,fontWeight:'600'},
 sparkle:{position:'absolute',right:15,top:10},sectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:10,marginTop:2},
 sectionTitle:{fontSize:17,fontWeight:'900',color:'#263E3B'},live:{fontSize:10,fontWeight:'900',color:'#15957F'},
 storageCard:{backgroundColor:'#fff',borderRadius:20,padding:16,marginBottom:12,borderWidth:1,borderColor:'#F3EBDD'},
 storageTop:{flexDirection:'row',justifyContent:'space-between'},storageLabel:{fontSize:12,fontWeight:'800',color:'#52625D'},storagePercent:{fontSize:11,fontWeight:'900',color:'#E36C59'},
 bar:{height:11,backgroundColor:'#F1EEE7',borderRadius:10,overflow:'hidden',marginTop:12,marginBottom:14},barFill:{height:'100%',backgroundColor:'#22B79A',borderRadius:10},
 storageNumbers:{flexDirection:'row',justifyContent:'space-between'},muted:{fontSize:10,color:'#8B9890'},number:{fontSize:15,fontWeight:'900',color:'#2D4540',marginTop:3},
 grid:{flexDirection:'row',gap:10,marginBottom:10},statCard:{flex:1,minHeight:112,borderRadius:18,padding:13,justifyContent:'space-between'},statIcon:{fontSize:18},statLabel:{fontSize:10,fontWeight:'800',color:'#FFFFFF',opacity:.9},statValue:{fontSize:20,fontWeight:'900',color:'#fff'},statSub:{fontSize:9,color:'#fff',opacity:.9},
 secondaryButton:{backgroundColor:'#fff',borderRadius:17,padding:13,flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:'#EFE9DC',marginBottom:9},secondaryIcon:{fontSize:25,color:'#15957F',marginRight:12},secondaryTitle:{fontSize:13,fontWeight:'900',color:'#344B45'},secondarySub:{fontSize:10,color:'#8B9890',marginTop:2},arrow:{fontSize:27,color:'#9AA9A1'},
 rootPill:{flexDirection:'row',alignItems:'center',gap:9,backgroundColor:'#E9F6F0',borderRadius:12,padding:10,marginBottom:6},rootName:{flex:1,fontSize:11,color:'#315D50',fontWeight:'700'},remove:{fontSize:10,color:'#D45F59',fontWeight:'800'},
 scanButton:{borderRadius:19,padding:16,flexDirection:'row',alignItems:'center',gap:13,marginTop:8,marginBottom:16,elevation:3},buttonEmoji:{fontSize:27},scanTitle:{fontSize:15,fontWeight:'900',color:'#fff',letterSpacing:.5},scanSub:{fontSize:10,color:'#E5FFF7',marginTop:3},buttonArrow:{fontSize:30,color:'#fff'},
 resultCard:{backgroundColor:'#fff',borderRadius:20,padding:15,marginBottom:16,borderWidth:1,borderColor:'#F0E8DB'},resultHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginBottom:10},resultTitle:{fontSize:16,fontWeight:'900',color:'#2D4540'},resultCount:{fontSize:10,fontWeight:'900',color:'#D85E5B',backgroundColor:'#FFF0EB',paddingHorizontal:9,paddingVertical:5,borderRadius:10},
 fileRow:{flexDirection:'row',alignItems:'center',paddingVertical:9,borderTopWidth:1,borderTopColor:'#F4F0E9',gap:8},fileDot:{width:8,height:8,borderRadius:4,backgroundColor:'#E99D42'},fileName:{fontSize:11,fontWeight:'800',color:'#3C4B45'},fileReason:{fontSize:9,color:'#8C9891',marginTop:2},fileSize:{fontSize:10,fontWeight:'900',color:'#15957F'},more:{fontSize:10,color:'#7C8B84',textAlign:'center',padding:8},empty:{fontSize:12,color:'#5E8074',paddingVertical:12},
 deleteButton:{borderRadius:14,padding:15,alignItems:'center',marginTop:12},deleteText:{fontSize:12,fontWeight:'900',color:'#fff',letterSpacing:.3},warning:{fontSize:9,color:'#C36A56',textAlign:'center',marginTop:9},
 activityCard:{backgroundColor:'#EAF5F0',borderRadius:19,padding:15,marginTop:2},activityLine:{flexDirection:'row',alignItems:'flex-start',gap:9,marginTop:12},activityDot:{width:9,height:9,borderRadius:5,backgroundColor:'#19A889',marginTop:3},activityText:{flex:1,fontSize:11,color:'#45675B',lineHeight:17,fontWeight:'600'},lastClean:{fontSize:10,color:'#71877D',marginTop:12},clock:{fontSize:10,color:'#71877D',marginTop:7},
 footer:{alignItems:'center',paddingTop:22},footerText:{fontSize:14,fontWeight:'900',color:'#D27B43'},footerSub:{fontSize:9,color:'#A4AAA2',marginTop:4}
});
