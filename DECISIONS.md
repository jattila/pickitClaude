# PickIt — elvetett megoldások és a döntések indoklása

Ez a dokumentum azt rögzíti, **mit próbáltunk és miért nem vált be**. A célja, hogy
egy zsákutcát ne kelljen kétszer végigjárni — sem nekem, sem másnak, aki később
ránéz a kódra és kézenfekvőbbnek gondol valamit, mint ami ott van.

Több pont **hibából** derült ki, nem tervezésből. Ezeknél a „miért nem vált be"
rész a lényeg.

---

## Billentyűzet kezelése Androidon

Ez volt messze a leghosszabb zsákutca-sorozat: **hat sikertelen megközelítés**,
mire kiderült, hogy három egymásra rakódott probléma van.

**A három ok, ami végül előkerült:**

1. A készülék ablaka **soha nem méretezik át** a billentyűzethez (edge-to-edge mód
   alatt), pedig ezt a beállítás ígéri
2. A rendszer által jelentett billentyűzet-magasság **~48 ponttal kevesebb** a
   valósnál
3. A gyártói (Samsung) billentyűzet a billentyűk fölé **saját eszköztárat** rajzol,
   amiről **egyetlen API sem ad tájékoztatást**

| Amit próbáltunk | Miért nem vált be |
|---|---|
| Beépített `KeyboardAvoidingView`, fejléc-magasságú eltolással | A mező jóval a billentyűzet fölé ugrott |
| A kompenzáció teljes kikapcsolása (feltéve, hogy a rendszer átméretez) | Nem méretez át — a billentyűzet teljesen eltakarta a mezőt |
| Kompenzáció eltolás nélkül | Emelt, de kevesebbet a kelleténél |
| Saját mérés az ablakmagasságból levezetve | 48 ponttal alultájolt (a jelentett magasság hibás) |
| Önkorrigáló mérési ciklus | Pontosan a *jelentett* billentyűzet-tetőhöz konvergált — csakhogy az sem a valódi |
| `pan` mód (az OS görgeti fel az ablakot) | Működött, **de a fejlécet is felvitte** — ezt a felhasználó kifejezetten nem akarta |
| Kitöltés a beviteli sor alá (rés nyerésére) | Az Android az elrendezés változása után **újraszámolja** a görgetést, és visszatolja |
| `react-native-keyboard-controller` beépített komponense | Pontosabb adatot használ, de **még mindig 58 ponttal** alultájolt |

**Amit helyette csinálunk:** a `keyboard-controller` billentyűzet-eseményeiből
számolunk (ez adja a legpontosabb magasságot), a beviteli sor tényleges pozíciójához
mérve, **plusz egy fix ráhagyás** a gyártói eszköztárra.

**Miért fix ráhagyás?** Mert a sáv magasságáról nincs adat. Olyan billentyűzeten,
aminek nincs ilyen sávja, ez kicsit nagyobb rést hagy — ez a rosszabbik eset, és
vállalható. **Az elfedés súlyosabb hiba, mint a laza térköz.**

**Tanulság a hibakereséshez:** négy kört futottam a tünet alapján következtetve, és
mind a négy téves volt. Az áttörést a **mérések naplózása** hozta (kiderült, hogy az
ablak nem méretezik át), majd egy **képernyőkép** (kiderült az eszköztár). Ha
legközelebb elrendezési hiba jön, egy képernyőkép többet ér bármennyi számolásnál.

---

## Az offline sáv elhelyezése

| Amit próbáltunk | Miért nem vált be |
|---|---|
| Lebegő sáv a képernyő tetején | Ráült a fejlécre: eltakarta a címet **és a vissza gombot** |
| A sáv a felső elrendezésbe, majd a navigáció felső behúzásának nullázása | A natív fejléc **nem React-oldalról** kezeli az állapotsávot — üres csík maradt |
| `headerStatusBarHeight` mind a három navigátorban | Ugyanaz az üres csík; ráadásul három helyre kellett átvezetni |

**Amit helyette csinálunk:** a sáv a képernyő **aljára** került. Ott nincs fejléc,
amivel ütközhetne — se takarás, se üres csík, se navigátoronkénti hekkelés.

Külön ok: offline állapotban különösen fontos, hogy a felhasználó **tudjon
navigálni** — pont ilyenkor eltakarni a vissza gombot a legrosszabb.

---

## Felfüggesztési értesítés e-mailben

**Amit próbáltunk:** a hivatalos Firebase „Trigger Email" bővítmény, ami egy
adatbázis-kollekcióból küld leveleket.

**Miért vetettük el:** külső szolgáltatót, SMTP-hitelesítést, alkalmazásjelszót és
egy bővítmény telepítését igényelte volna — mindezt **egyetlen mondatnyi üzenetért**.
A felhasználó megítélése szerint „körülményes és felesleges is".

**Amit helyette csinálunk:** az értesítés az **appon belül** jelenik meg a
felfüggesztett tagnak, a következő indításkor, a tulajdonos e-mail címével együtt.

**Amit menet közben meg kellett oldani:** az értesítés nem kerülhetett a csoport
alá, mert a felfüggesztett tag onnan már semmit nem olvashat — így pont a
tulajdonos címét nem érné el. Ezért a **saját felhasználói adatai alá** kerül, ami
az egyetlen hely, ami nyitva marad neki.

---

## Ajánlások adatbázis-lekérdezésből

**Amit próbáltunk:** az ajánlásokat közvetlenül az adatbázisból kérdezni le, névre
szűrve.

**Miért nem vált be:** a Firestore **csak a név elejére** tud szűrni — szó közepi
keresést nem támogat. Ez adatbázis-szintű korlát, nem kerülhető meg lekérdezéssel.

**Amit helyette csinálunk:** a katalógust egyben betöltjük, és **helyben szűrünk**.
Egy háztartás katalógusa elég kicsi ehhez, ráadásul így **gyorsabb is**: a betöltés
gépelési munkamenetenként egyszer fut, nem karakterenként, a szűrés pedig hálózat
nélkül, azonnal.

---

## A katalógus hatókörének kikövetkeztetése

**Amit próbáltunk:** a csoport katalógusát abból megállapítani, hogy a megnyitott
lista melyik csoporthoz tartozik.

**Miért nem vált be:** a csoport rejtett listája **csak az első tétel felvételekor
jön létre**. Amíg nincs, nincs miből kikövetkeztetni a csoportot, és a lekérdezés
némán **a személyes katalógusra esett vissza** — a felhasználó a csoportban a saját
termékeit látta felajánlva, a csoportéit viszont nem.

**Amit helyette csinálunk:** a képernyő **kimondja**, melyik katalógusról van szó,
ahelyett hogy egy dokumentum létezéséből következtetnénk rá.

---

## Rendezés az adatbázis-lekérdezésben

**Amit próbáltunk:** a tételeket a lekérdezés rendezze (bejelöltség és létrehozás
szerint).

**Miért nem vált be:** a Firestore **kihagyja a találatokból** azt a dokumentumot,
amelyikből hiányzik a rendezési mező. Egy hiányosan létrejött tétel így **teljesen
láthatatlanná vált** — se a listán nem jelent meg, se újra felvenni nem lehetett,
mert a rendszer létezőnek találta.

**Amit helyette csinálunk:** a lekérdezés rendezetlen, a rendezés a kliensen
történik. Ez egyben a két tárolót (helyi és felhő) is egységesíti, és megszünteti a
„láthatatlan tétel" hibaosztályt.

---

## Részleges írás a tétel felvételekor

**Amit próbáltunk:** offline állapotban, amikor nem lehet ellenőrizni, létezik-e már
a tétel, csak a biztosan ismert mezőket írni — nehogy felülírjunk egy más által
bejelölt tételt.

**Miért nem vált be:** a kihagyott mezők miatt a tétel **kimaradt a lekérdezésből**
(lásd az előző pontot), tehát a felhasználó számára eltűnt.

**Amit helyette csinálunk:** mindig a **teljes** kezdőállapot íródik ki, a „ne
duplikálj, ne írd felül más bejelölését" védelem pedig a felületre került, a már
betöltött listaelemek alapján. Ez offline is helyes, mert azok az adatok a
gyorsítótárból jönnek — szemben egy friss lekérdezéssel, ami offline egyszerűen
hibára fut.

---

## Vendég mód névtelen fiókkal

**Amit fontolgattunk:** a regisztráció nélküli használatot a háttérben létrehozott
névtelen fiókkal megoldani.

**Miért vetettük el:** a követelmény szó szerint az volt, hogy „a telefon jegyezze
meg" — ehhez semmilyen fiók nem kell. A tisztán helyi tárolás egyszerűbb, nincs
szinkronizálni való, és nem hoz létre a felhasználó tudta nélkül fiókot.

---

## Belépés telefonszámmal vagy e-mailes varázslinkkel

**Amit fontolgattunk:** jelszó helyett e-mailben küldött belépési link.

**Miért vetettük el:** mobilon ehhez az a Firebase-szolgáltatás kellene, amit 2025-ben
megszüntettek — ma megbízhatatlan út lenne.

**Amit helyette csinálunk:** e-mail + jelszó, jelszó-visszaállítással.

---

## Sor-műveletek megjelenítése

| Amit próbáltunk | Miért nem vált be |
|---|---|
| Hosszú nyomásra alulról felcsúszó menü | A felhasználó **ugyanazt** a panelt kérte, mint amit a csúsztatás ad |
| Beépített csúsztatás-komponens | **Kitolta a sort** a képernyőről; a kérés az volt, hogy a sor maradjon helyben |
| Egymásba ágyazott érintés-kezelők | A belső **elnyelte** a hosszú nyomást, a menü egyáltalán nem jött elő |
| Csúsztatásra és hosszú nyomásra jobbról beúszó gombsor | Működött, de **nem látszott**, hogy ott van. 2026-11-29-én a felhasználó helyette látható ⋮ menüt kért, hosszú nyomás és csúsztatás nélkül |

**Amit helyette csinálunk:** minden sor végén egy **⋮ gomb**, ami lenyíló menüt nyit
(`RowMenuButton`). A menüt a gyökérben egyszer felcsatolt `RowMenuHost` rajzolja.

A menü **nem `Modal`**, mert szinte minden menüpont egy párbeszédablakot nyit:

- iOS-en egy záródó Modal alatt nem jelenik meg a következő Modal, így a megerősítő
  ablak csendben elmaradna;
- Androidon a Modal külön ablak, ami miatt az átnevezésnél nem jött fel a billentyűzet
  (lásd `PromptDialog`).

A tételeknél a csillag (kedvenc) külön gomb marad a ⋮ mellett. A tagok e-mail címe
**sima koppintásra** jelenik meg.

---

## Görgetés az új tételhez

| Amit próbáltunk | Miért nem vált be |
|---|---|
| Listakomponens beépített „görgess ehhez az elemhez" függvénye | A virtualizáció miatt megbízhatatlan volt |
| Ugyanaz, hibakezeléssel és újrapróbálkozással | Továbbra sem talált oda |

**Amit helyette csinálunk:** a ténylegesen kirajzolt sor pozícióját mérjük, és oda
görgetünk. A cél azonosítóját már az írás **előtt** beállítjuk, mert az kiszámítható
— így nincs érzékelhető késleltetés.

---

## Digest-számlálók a listák alatt

**Amit terveztünk:** a függő változásokat a listákhoz tartozó tagoknál tárolni.

**Miért változtattunk:** az ütemező felhasználónként dolgozik, így minden futásnál a
projekt **összes listáján** kellene keresnie.

**Amit helyette csinálunk:** a számlálók a **címzett felhasználó alatt** vannak, így
egy felhasználó függő változásai egyetlen kis olvasással előjönnek.

---

## Katalógus írása a kliensről

**Amit próbáltunk:** a katalógus-bejegyzéseket az app írja, amikor tételt vesz fel.

**Miért változtattunk:** a katalógus hatókörét (csoport vagy személyes) a szerver
tudja megbízhatóan eldönteni, és így a szabályok is szigoríthatók.

**Amit helyette csinálunk:** a bejegyzéseket szerveroldali trigger hozza létre. A
kliens csak **szerkesztheti és törölheti** a sajátját.

**Amit menet közben javítani kellett:** a létrehozás teljes tiltása megtörte a
katalógus-szerkesztő átnevezését — mert ha a név alapvetően megváltozik, az új
bejegyzésnek számít. Ezért a létrehozás mégis engedélyezett a jogosult felhasználónak.

---

## A fejlesztői szerver elérése hálózatváltáskor

**Amit próbáltunk:** alagút mód (az Expo szerverein keresztül), amikor a telefon nem
érte el a Macet.

**Miért nem ez lett az alap:** a JS csomag ~11 MB, és alagúton keresztül **kétszer
utazik** az interneten — mobilneten lassú és pazarló.

**Amit helyette csinálunk:** helyi hálózaton dolgozunk, és ha a Mac hálózatot vált,
kifejezetten megadjuk neki a címet — mert magától `127.0.0.1`-re esik vissza, amit a
telefon soha nem ér el.

**Tanulság:** ha „failed to connect" jön, elsőként a két IP-címet érdemes
összevetni. Ha az első három számcsoport nem egyezik, a két eszköz **külön
hálózaton** van, és semmilyen beállítás nem segít.

---

## A beviteli sáv áthelyezése a képernyő tetejére

**Amit felajánlottunk:** ha a beviteli mező felülre kerül, a billentyűzet soha nem
takarhatja el, tehát az egész probléma megszűnik — készüléktől és billentyűzettől
függetlenül.

**Miért nem ez lett:** a felhasználó a natív megoldást választotta, hogy a megszokott
alsó beviteli sáv megmaradjon.

Ez maradjon feljegyezve: ha a billentyűzet-kezelés a jövőben újra gondot okoz,
**ez a megoldás technikailag hibátlan**, és csak a megszokáson múlik.

---

## App Check iOS fordítási hibája — négy nekifutás, három téves

**A tünet:** minden iOS build elhasalt ugyanezzel:

```
declaration of 'RCTBridgeModule' must be imported from module
'RNFBApp.RNFBAppModule' before it is required
```

**Amit próbáltunk, és miért nem volt jó:**

1. `CLANG_ALLOW_NON_MODULAR_INCLUDES_IN_FRAMEWORK_MODULES` az **app targetre** —
   abból a feltevésből, hogy az áthidaló fejléc fordítása bukik el. Nem az volt.
2. `@import RNFBApp;` az áthidaló fejléc élére — ugyanazon a téves feltevésen.
3. Az App Check **config plugin kivétele** az `app.json`-ből — ha a fejléc a baj,
   plugin nélkül nincs fejléc. A hiba plugin nélkül is pontosan ugyanaz maradt.

**Ami tényleg volt:** a hiba **soha nem az áthidaló fejlécben** volt, hanem magában
a podban — `RNFBAppCheckModule.h:24`. Ez mindvégig ott állt a hibaüzenetben, csak
az EAS összefoglalója nem mutat fájlnevet, és az első három nekifutás ezt nem
ellenőrizte. A teljes Xcode-napló (brotli-tömörítve, a `logFiles` mezőben) egy
perc alatt megmutatta.

**A megoldás:** ugyanaz, amit a projekt már két másik RNFirebase csomagnál használ —
a `<React/RCTBridgeModule.h>` importot a fájl **elejére** kell tenni, bármi elé, ami
az `RNFBApp`-ot behúzza. Különben az `RNFBApp` modultérképe magának követeli az
`RCTBridgeModule` deklarációját. Rögzítve két patchben:
`@react-native-firebase+app-check+25.1.0.patch` és
`@react-native-firebase+analytics+25.1.0.patch` — az App Check javítása után a hiba
változatlan formában átugrott az Analyticsre, ugyanabból az okból. A négy RNFirebase
csomagból, amelyik a `RCTBridgeModule`-t használja, immár mind a négy patchelt; az
`auth` és az `app` eltérő sorrendet használ, de azok hónapok óta hibátlanul fordulnak.

**Tanulság:** a build-összefoglalók hibalistája fájlnév nélkül félrevezető. Egy több
órás build kilövése előtt **a teljes naplót** kell megnézni — az EAS `logFiles`
mezőjében elérhető, és letölthető.

---

## A megosztás megfordítása: a lista kap közönséget, nem a csoport kap listát

**A helyzet:** eddig a csoport volt a tároló. Előbb csoportot hoztál létre, aztán
azon belül listát. Az `agents4.md` viszont a fordítottját kéri: van egy listád, és
egy adott ponton eldöntöd, kikkel osztod meg — a csoport neve ekkor születik meg.
A buli-példa ezt teszi egyértelművé: „lehessen listát létrehozni, amit a résztvevők
között meg lehet osztani".

**Amihez nem kellett hozzányúlni:** az adatmodellhez. A `lists.groupId` már eddig is
pontosan azt jelentette, hogy „kikkel van megosztva", `null` = privát. Megosztani
tehát egyetlen mező átírása. A séma megtartása azt is jelenti, hogy a régi csoportok
változatlanul működnek.

**Az egyetlen új mező:** `groups.mainListId`. Ez választja szét a két megosztási
módot anélkül, hogy két mechanizmus kellene hozzá:

- a **fő bevásárlólistát** osztod meg → `mainListId` beáll → minden tag főképernyőjén
  beszúrt listaként jelenik meg;
- egy **külön listát** osztasz meg → `mainListId` marad `null` → a lista sorként
  jelenik meg a többi között, „megosztva · Csoport" jelzéssel.

Hiányzó mező esetén marad a régi, determinisztikus `gdefault_` feloldás, tehát a
korábban létrehozott csoportok alakja nem változik.

**Miért fülek, és nem egymás alatt felsorolt listák:** a főképernyőn egyetlen
beviteli sor van. Ha több lista tételei egyszerre látszanának, a beírt tétel célja
kétértelmű lenne. A `ScopeSelector` ezt teszi kimondottá — és egyetlen listánál nem
jelenik meg egyáltalán, tehát aki nem oszt meg semmit, ugyanazt a képernyőt látja,
mint eddig.

**Két csapda, amit menet közben kellett befoltozni:**

1. *A lista kétszer jelent volna meg.* A profil `defaultListId`-je a megosztás után
   is a most elajándékozott listára mutatott, így az „Saját" és a csoport füle alatt
   is ugyanaz a lista állt volna, és mindkettő bele is írt volna. A megosztás ezért
   nullázza a `defaultListId`-t: a privát lista újra üresen indul, az elsőt felvett
   tételkor jön létre.
2. *A csoport törlése adatvesztés lett volna.* Eddig a `deleteGroup` a csoport
   minden listáját törölte — ez helyes volt, amíg a listák a csoporton belül
   születtek. Most viszont a saját bevásárlólistád is lehet köztük. A törlés ezért
   a saját listáidat visszaállítja privátra, ahelyett hogy törölné őket.

**Biztonsági szabály:** a `groupId` átírása az egyetlen módosítás, ami *tágítja* a
lista láthatóságát, ezért külön feltételeket kapott. Csak a tulajdonos teheti — egy
megosztott lista minden tagja szerkesztheti a listát, és nélküle bármelyikük
továbbadhatná egy olyan körnek, amihez a tulajdonos nem járult hozzá. A cél csoportnak
ráadásul tagja kell legyen a hívó, így listát nem lehet olyan csoportba tolni, ahol a
hívó nincs bent. Az `ownerId` minden módosításnál rögzített, különben ez megkerülhető
lenne.

**Meghívó visszavonása:** kibővítve a meghívó küldőjére. Meghívni eddig is bármelyik
tag tudott (`createInvite` a `memberIds`-t nézi), visszavonni viszont csak a
tulajdonos — így aki elgépelt egy címet, egy hetet várhatott a lejáratra.

## Meghívó link https-en, saját scheme helyett

**A helyzet:** a meghívóban `pickit://join/KÓD` link állt. A legtöbb üzenetküldő és
levelezőprogram ezt nem teszi kattinthatóvá, és akinél nincs meg az app, annál nem
nyit meg semmit. A meghívottak többségénél pedig éppen ez a helyzet.

**A döntés:** a link `https://pickitclaude.web.app/join/KÓD`. Ha az app telepítve
van, az iOS (Universal Links) és az Android (App Links) az appnak adja át. Ha nincs,
egy statikus oldal nyílik meg a kóddal, egy „Megnyitás az appban" gombbal (ez a
régi scheme-es link) és a letöltési linkekkel. Saját domain híján a Firebase
Hosting alapcíme, mert ugyanebben a projektben van, és nem kerül pénzbe.

**Miért `/dev/join/` a fejlesztői változatnak:** a fejlesztő telefonján mindkét
build fent van. Közös útvonalnál iOS-en mindig a listában elsőként szereplő app
nyílna meg, Androidon pedig választó ablak jönne. Külön útvonallal mindkét link
abban a buildben nyílik meg, amelyik készítette. Ugyanezt az elvet követte a
`pickit-dev://` scheme is. Az appon belül az `app/+native-intent.tsx` visszahajtja
a `/join/[code]` képernyőre.

**Miért nincs a weboldalon a csoport neve:** ahhoz az oldalnak a szervert kellene
hívnia. Ez App Check nélkül futna, és a kikényszerítés bekapcsolása után elromlana.
A kód és a letöltés elég ahhoz, hogy az illető eljusson az appig, ahol a név már
megjelenik.

**Referrer-Policy: no-referrer:** a kód az URL-ben van. Nélküle a Play vagy a
TestFlight oldala megkapná a Referer fejlécben.

**Ára:** új natív buildek kellenek (`associatedDomains`, `intentFilters`), és a két
ellenőrzőfájlt karban kell tartani, ha az aláíró kulcs vagy a Team ID változik
(OPERATIONS.md 15. pont). A régi buildeken a link a weboldalt nyitja meg, ahonnan
a gomb a régi módon továbbviszi az appba, tehát semmi nem romlik el.

---

## Kategóriák: a tételhez tartoznak, a katalógus csak megjegyzi őket

**A cél:** a boltban egy-egy részlegen sok tétel van egymás mellett. Ha a lista
részlegenként csoportosít, a bevásárlás egy körben elintézhető.

**Amit javasoltam, és amit végül választottunk:** én a kategóriát a termékhez
tettem volna, a katalógusba. Akkor egyszer kellene beállítani, és a csoport minden
listáján ugyanoda kerülne. A felhasználó a **tételhez** kötötte (2026-12-04). Az
eredmény mégis közel van ehhez, mert a katalógus megjegyzi, hol volt a termék
legutóbb, és a következő felvételnél azt adja meg. Így egy-egy tétel kivételként
máshová tehető anélkül, hogy a többi listán bármi elmozdulna.

**Hogyan működik:**
- A tétel `categoryId` mezője a lista hatókörének (csoport, illetve a tulajdonos)
  egyik kategóriájára mutat. Ha a mező üres, vagy olyan kategóriára mutat, ami már
  nincs meg, a tétel az „Egyéb” alá kerül. Kategória törlésekor ezért nem kell a
  tételeket átírni.
- **A megjegyzett kategóriát** a felhőben az item-triggerek írják a katalógusba,
  mert a szerver tudja, melyik hatókör katalógusába tartozik a lista.
  - Felvételkor csak akkor írják be, ha a tételnek van kategóriája. Ha valaki nem
    választ kategóriát, az még nem jelenti, hogy a terméknek nincs.
  - A ⋮ menüben választott „Kategória nélkül” viszont szándékos, ezért azt is
    megjegyzik.
- A kategória azonosítója a név slugja a létrehozáskor, utána **nem változik**.
  Átnevezéskor csak a név változik, így a tételek hivatkozása nem törik el.

**A mirelit és a fagyasztott a nevéről kerül a helyére (2026-12-19):** a „mirelit
borsó” vagy a „fagyasztott málna” magától a „Fagyasztott” alá kerül
(`src/utils/autoCategory.ts`).
- Csak akkor, ha a tételnek nincs kategóriája. A kézzel választott, illetve a
  katalógusban megjegyzett kategória mindig erősebb.
- **Megjelenítéskor dől el, nem mentjük a tételhez.** Így a már listán lévő
  tételekre is azonnal érvényes, átnevezéskor követi az új nevet, és nem kell
  hozzá sem adatátírás, sem Cloud Function.
- Emiatt az ilyen tételnél a választóban nincs „Kategória nélkül”: a neve úgyis
  visszatenné. Másik kategória választható.
- Az alapkategóriát az azonosítójáról is felismeri, tehát átnevezve is. Ha
  törölték, egy saját „Mirelit” vagy hasonló nevű kategória lép a helyére, ennek
  híján a tétel az „Egyéb” alatt marad.
- Kivétel a „mirelit zacskó” (tasak, doboz, fólia) és a „nem fagyasztott …”.

**Az alapkészlet és a `_seeded` jelző:** minden hatókör 12 alapkategóriával indul.
- Mindenhol ugyanazok az azonosítóik. Ezért nem lesz duplikáció, ha két tag
  egyszerre tölti fel őket, és a megosztott listán is egyeznek.
- A feltöltés a felhőben **csak online** fut, a szerver válasza alapján.
  - Egy üres gyorsítótár nem mondja meg, volt-e már feltöltés.
  - Egy offline sorba állított feltöltés pedig később felülírhatna egy közben
    átnevezett kategóriát.
- A jelző miatt nem jönnek vissza az alapkategóriák, ha valaki mindet törölte.

**Átvitel hatókörök között:** megosztáskor a tételek a régi hatókör kategóriáira
mutatnak. Átvitel nélkül a lista épp akkor hullana „Egyéb”-be, amikor másoknak
megmutatjuk.
- Új csoport a megosztó **teljes** készletét kapja meg, a sorrenddel és a
  jelzővel együtt.
- Meglévő csoport, a megosztás megszüntetése és a regisztráció utáni adatátvitel
  esetén csak a hiányzó kategóriák kerülnek át, a cél végére.

**Sorrendezés ▲▼ gombokkal, húzás helyett:** ugyanazért, amiért a sorokban ⋮ menü
van hosszú nyomás helyett: ami egy soron elvégezhető, az látsszon rajta. Új
függőség sem kell hozzá. Egy lépés minden kategória sorszámát a pozíciójára írja
át, nem csak a két cseréltét: két tag egyidejű átrendezése egyforma sorszámokat
hagyhat hátra, és két egyforma érték cseréje semmit nem változtatna.

**A rendezés hozzáadási sorrend lett ABC helyett** (szintén 2026-12-04): a
kategórián belül elöl a kedvencek, utána a felvétel sorrendje, mint egy papíron
írt listán. ABC-kapcsoló egyelőre nincs. (2026-12-19 óta a kategóriás nézet
kapcsolóval jön elő, lásd „Saját sorrend az alap”.)

## Ékezet: a „víz” és a „viz” két név, és az app rákérdez

**Döntés (2026-12-05):** a termék azonossága a pontos név: a kis- és nagybetű, illetve
a szóközök nem számítanak, az ékezet igen (`nameKey`). Ha a beírt név csak
ékezetben tér el egy meglévőtől, az app megkérdezi: „Ugyanaz a termék?”.
- **Ugyanaz:**
  - ha a listán van, a meglévő tételt használja, a megvettet visszateszi;
  - ha csak a katalógusban van, a katalógus írásmódjával veszi fel.
- **Külön tétel:** külön terméket hoz létre.

**Miért:** korábban az ékezet nélküli slug volt a dokumentum azonosítója, így a
„viz” és a „víz” ugyanaz a dokumentum volt. A második írásmód beírása után nem
történt semmi, a katalógusban pedig mindig az utoljára beírt írásmód maradt. A
magyarban viszont az ékezet szavakat különböztet meg (tök/tok, méz/mez), ezért
egyik írásmódot sem lehet szó nélkül a másikra cserélni. Az ékezet nélküli,
siető gépelést pedig nem szabad büntetni, ezért az app nem dönt helyette, hanem
kérdez. Kétszer ugyanarra nem kérdez rá: a katalógusban már szereplő írásmód
önálló termék, akár a kérdésre adott válasz, akár egy ajánlásra koppintás tette
oda.

**Hogyan:**
- **A dokumentum-azonosító csak tárolási kulcs, nem a név:**
  - új termék az ékezet nélküli slugot kapja, ha szabad, mint eddig, így két
    telefon offline is ugyanabba a dokumentumba ír;
  - a második írásmód generált azonosítót kap;
  - a régi adatot nem kellett migrálni: a `tejfol` azonosítójú „tejföl” érvényes
    marad.
- **Keresés mindig név szerint:**
  - a `normalizedName` (ékezet nélküli) mezőre szűrünk, utána `nameKey` szerint;
  - Firestore-ban ez offline a gyorsítótárból is működik;
  - a tétel és a katalógusbejegyzés is így kapcsolódik egymáshoz, a kliensen és a
    Cloud Functionsben (`catalogPath.ts`, ahol a `nameKey` másolata van) egyaránt.
- **Az átnevezés helyben történik:**
  - nincs többé törlés és újralétrehozás, mert az azonosítónak nem kell követnie
    a nevet, így mező sem veszhet el közben;
  - a katalógusbejegyzés az új névhez kerül, vagy ha annak már van saját
    bejegyzése, a régi törlődik. Továbbra is úgy kezeljük, hogy az átnevezés a
    régi név hibáját jelzi.
- **Egyetlen párbeszéd:** a megvett tételnél az „Ugyanaz” rögtön visszateszi a
  tételt, nem nyit második kérdést. Az iOS nem megbízható, ha egy Modal akkor
  nyílik, amikor a másik épp bezárul.

**Átmenet:** a régi appverzió még az azonosítóval dönt, ezért amíg frissül, egynek
veszi a két írásmódot. Ez adatot nem ront el.

## Boltok: szűrés a lista fölött, saját rajzú ikonokkal

**Döntés (2026-12-05):**
- A tételhez a kategória mellett egy bolt is rendelhető, legfeljebb egy.
- A lista fölötti sávban egyszerre több bolt is bekapcsolható, és a bolt nélküli
  tételeknek külön „Bárhol” kapcsolójuk van. Szűréskor csak a bekapcsoltak
  tételei maradnak.
- 12 alapbolt van: Aldi, Lidl, Tesco, Spar, Auchan, CBA, Coop, Roni, Interspar,
  Penny, dm, Rossmann. A készlet a kategóriákhoz hasonlóan bővíthető.

**Miért szűrés, és nem csoportosítás:** a boltban állva az számít, mit kell ott
venni. A kategóriák szerinti csoportosítás közben is kell, mert a bolton belüli
utat követi. Ha a boltok szerinti tagolás is erre kerülne, két szint fejléc lenne
egymásba ágyazva egy telefonképernyőn.

**Több bolt, külön „Bárhol” kapcsoló (módosítva 2026-12-06):** eredetileg
egyszerre egy boltra lehetett szűrni, és a bolt nélküli tételek mindig látszottak,
mert azokat bárhol meg lehet venni. A felhasználó kérésére változott:
- Egy útvonalon több bolt is van, ezért egyszerre több bolt bekapcsolható.
- A bolt nélküli tételek is ki-be kapcsolhatók, mert van, aki csak a boltokhoz
  kötött tételeket akarja látni. Ha semmi sincs bekapcsolva, minden látszik.
- A kapcsoló neve „Bárhol”, nem „Bolt nélkül”, mert ezt jelenti: ezeket bárhol
  meg lehet venni. A sávban rögtön a „Mind” után áll, és mindig látszik. A
  tételek boltválasztójában is így hívják.
- Az első bolt bekapcsolásakor a „Bárhol” magától bekapcsol. Egy boltra szűrve
  a tej és a kenyér nem tűnhet el, hiszen ott is meg lehet venni. Ha valaki
  ezután kikapcsolja, kikapcsolva marad, a következő bolt nem kapcsolja vissza.
- Ha az utolsó bolt is kikapcsol, a szűrő kiürül, a „Bárhol”-lal együtt, mert
  amiért bekapcsolt, az már nincs. Csak a „Bárhol” akkor marad bekapcsolva
  egyedül, ha valaki a „Mind” állapotból közvetlenül arra koppint. Ha előbb a
  „Bárhol”-t, aztán egy boltot kapcsol be, majd azt a boltot ki, a szűrő
  szintén kiürül. Ez az egyszerűbb szabály ára: nem kell külön megjegyezni, hogy
  a „Bárhol” magától vagy kézzel kapcsolt-e be.
- A szűrés közben felvett vagy visszatett tétel boltját (vagy a „Bárhol”-t)
  az app bekapcsolja. Különben a tétel a felvétel pillanatában eltűnne, és úgy
  tűnne, mintha nem került volna fel. A ⋮ menüben máshova átrakott tétel viszont
  eltűnik, mert ott ez a szándék.
- A „Bárhol” kulcsa a szűrőben `NO_STORE_KEY` (`_none`). Ilyen azonosítójú
  bolt nem lehet, mert a slugok nem kezdődnek aláhúzással.
- A „Megvéve” rész szűréskor is teljes, mert az már a bevásárlás története.
- Ha egy boltot törölnek, a hozzá rendelt tételek a „Bárhol” alá kerülnek. A kód
  ugyanúgy kezeli, mint a törölt kategóriát: a hivatkozás megmarad, de ismeretlen
  azonosítónak számít.

**A kategóriák kódját általánosítottam, nem lemásoltam:** a bolt pontosan úgy
viselkedik, mint a kategória.
- Mindkettő hatókörhöz tartozó, kézzel rendezett névkészlet `_seeded` jelzővel.
- A katalógus mindkettőnél megjegyzi a legutóbbit, és megosztáskor mindkettőt át
  kell vinni.
- Egy `TagKind` paraméter (`'categories' | 'stores'`) választja ki a
  gyűjteményt, a táblát, az alapkészletet és a szövegeket (`src/config/tags.ts`).
  - A Firestore-ban `users/{uid}/stores` és `groups/{gid}/stores`;
  - a vendég adatbázisában `stores` tábla.
  - A vendég `_seeded` jelzője a kategóriáknál régi néven maradt, a meglévő
    telepítések miatt; a boltoké `_seeded_stores`.

**Saját rajz, nem hivatalos logó:**
- Az ikonok (`StoreIcon`) a láncok színeit és jellegzetes formáit idézik,
  leegyszerűsítve. A valódi logók 20–24 pt-on olvashatatlanok lennének.
- A hivatalos logókhoz a nyilvános áruházi kiadásnál a márkatulajdonos engedélye
  kellhet (App Store 5.2.1).
- A rajz a bolt azonosítójához tartozik, így egy átnevezett alapbolt megtartja.
- A saját boltok a nevük kezdőbetűit kapják egy azonosítóból számolt színen.
- A Coop és a Roni színei becslések, mert nem találtam rájuk megbízható forrást.

**Miért került be az SVG:** a rajzokhoz a `react-native-svg` kellett (15.12.1, ezt
írja elő az SDK 54). Natív modul, ezért megváltozott a fingerprint, és új buildek
kellettek. Ugyanebben a körben frissült három javítóverzió az SDK 54-en belül:
`expo` 54.0.37, `expo-constants` 18.0.14 és `expo-updates` 29.0.20.

**A szűrés listánként él, az app újraindításáig:** `uiStore.storeFilters`.
- Egy lista elhagyása és újbóli megnyitása után is megmarad.
- Újraindításkor elvész, mert arról szól, melyik boltban állsz éppen.

## Saját sorrend az alap, a kategóriák kapcsolóval

**Döntés (2026-12-19):** a lista alapból egyetlen blokk, felvételi sorrendben,
és a ≡ fogantyúval bárhogyan át lehet rendezni. A lista fölötti „Kategóriák”
kapcsoló hozza elő a kategóriás nézetet.
- Először fordítva volt: „Saját sorrend” néven kellett bekapcsolni az
  átrendezhető nézetet. Még kiadás előtt megfordítottuk, a felhasználó kérésére.
- A kapcsoló listánként külön áll, és újraindítás után is megmarad. A
  boltszűrővel ellentétben ez nem a mostani vásárlásról szól, hanem arról, ki
  hogyan szereti látni a listát.
- A kialakított sorrend a kategóriás nézet alatt is megmarad.
- Átrendezhető nézetben a kedvencek is a helyükön maradnak. Ha felül
  lebegnének, semmit nem lehetne föléjük tenni. Előre csak a kategóriás nézet
  sorolja őket.
- Amíg a listán semminek nincs kategóriája, a kapcsoló nem látszik, mert nem
  lenne mit csoportosítani. Bekapcsolva viszont mindig elérhető marad.

**Mindenkinek saját sorrendje van, közös listán is.** Én közös sorrendet
javasoltam, a felhasználó a sajátot választotta. Így senkinek nem rendeződik át
a lista a kezében azért, mert más másképp járja be a boltot.

**Hol van:** `users/{uid}/listViews/{listId}`: `{ byCategory, order }`.
Vendégnél a `list_views` SQLite-tábla, ez regisztrációkor átkerül a fiókba.
- Nem a tételen van, mert az mindenkié. Így nem is indít Cloud Functiont, és
  nem kerül az értesítésekbe.
- Az `order` a teljes sorrend, nem sorszámok a tételeken: egy felhasználó írja,
  nincs mit összefésülni. Minden húzás a lista mostani tételeivel írja újra,
  ezért a törölt tételek maguktól kikopnak belőle.
- Egy eleme `tételId@createdAt`. Az azonosító a név slugja, ezért a törölt, majd
  újra felvett tej ugyanazt kapja, és a régi helyére ugrana a lista vége helyett.
- Ami nincs az `order`-ben, az a végére kerül, felvételi sorrendben.
- A lista **nem vár** erre az adatra. Net nélkül a Firestore első válasza egy még
  nem látott dokumentumról másodpercekig késhet, és addig üres lista látszana.
  Amíg nem jön meg, az alapnézet látszik.

**Húzás, pedig a kategóriáknál ▲▼ van:** ott 12 elem van, itt akár 50, és egy
tételt 20 hellyel feljebb vinni 20 koppintás volna. Az ottani elv nem sérül: a
fogantyú látszik a soron, nem rejtett hosszú nyomás. Képernyőolvasóval a sor
„Feljebb” és „Lejjebb” művelete végzi ugyanezt.

**Saját megoldás, nem csomag (`ReorderableRows`):** a gesture-handler és a
reanimated már benne van az appban, ezért OTA-val kiadható.
- A `react-native-sortables` csomagnál nyitott hiba, hogy adatváltozás után
  Androidon rossz helyen érzékeli az alatta lévő elemek érintését (#611). Nálunk
  minden bejelölés adatváltozás, és épp ott van a „Megvéve” rész.
- A sorok a rendes elrendezésben maradnak, húzás közben csak a rajzuk tolódik el.
- Ejtéskor az eltolt sorok új `key`-t, vagyis új nézetet kapnak. A régin a UI
  szálon még ott az eltolás, és egy képkockára rossz helyen villannának fel.
- A sorok helyét a magasságaikból számoljuk, nem a mért helyükből, mert az
  késhet, ha fölöttük épp eltűnt vagy megjelent egy sor.
- Elengedéskor az ujj utolsó helye számít, nem az utolsó képkocka. Akadozó
  telefonon a kettő között egy sornyi eltérés is lehet.

## Betűméret és tételtávolság: a telefonon és a fiókban is

**Döntés (2026-12-19):** a Beállítások „Megjelenés” részében a betűméret és a
tételek távolsága is lehet kisebb, normál vagy nagyobb.
- **Két helyen tároljuk.** A telefonon (a helyi `meta` táblában), mert vendégként
  is kell, és induláskor nem várhat a hálózatra. Bejelentkezve a fiókban is
  (`users/{uid}.settings.textSize` és `rowSpacing`), így új telefonra is átjön.
  Először csak a telefonon volt, a felhasználó kérésére került a fiókba is.
- **Eltérésnél a fiók dönt.** Egy másik telefonon tett változtatás ide is átjön.
  Kijelentkezéskor az utolsó méret marad.
- Regisztrációkor a vendégként választott méret bekerül az új profilba. Olyan
  régebbi fiókba, amelyikben még nincs méret, az app a telefonét írja be, de csak
  ha a profilt a szerverről olvasta: egy régi gyorsítótárból nézve felülírhatná
  azt, amit egy másik telefon már elmentett.
- A mentés `updateDoc`, nem `setDoc` + `merge`: az utóbbi létrehozhatna egy
  félkész profilt, és egyszer már ezen csúszott el a vendéglista átköltöztetése.
- **Csak a sorokra vonatkozik:** a tételekre, a kategóriafejlécekre, a katalógusra
  és a „Listáim” soraira. Az egész app méretezése kb. 35 fájlt érintene, és arra
  ott van a telefon saját betűméret-beállítása, amely ezzel együtt is érvényes.
- Minden sor a saját alapméretéből számol (`useRowSizes`), így a „Normál” mindenhol
  az eredeti kinézet.
- Ugyanaznap minden sor alul-felül 1-1 ponttal alacsonyabb lett, mindhárom
  állásban.
- A csillag, a ⋮, a ≡ és a jelölőkör nem változik, és a „Kisebb” távolság sem
  szűkebb ennél: egy sor így kb. 43 pont magas, és minél alacsonyabb, annál
  könnyebb a szomszédot eltalálni.

## Hibakövetés: Sentry, nem Crashlytics

Egy tesztelő azt jelentette, hogy offline megnyitva eltűnt a listája, és
netre kapcsolva visszajött. Nem tudtuk reprodukálni, és nem volt semmi
nyomunk: az app élesben semmit nem naplózott. A Firestore-hibákat csak
fejlesztői módban írta ki, és nem volt hibahatár (ErrorBoundary) sem.

**Firebase Crashlytics:** ingyenes, és a Firebase konzolban van.
- A natív összeomlásokra jó, de ennek az appnak a hibái JS- és
  szinkronizációs hibák.
- A JS-hibák stack trace-éhez nem kezel source mapet.
- Az előzményeket (breadcrumbokat) kézzel kell naplózni.
- Nincs beépített hibabejelentő és képernyő-visszajátszás.

**Sentry:** az ingyenes csomag egy fejlesztőnek elég.
- A source mapeket az EAS Update bundle-ökhöz is kezeli, és sok a
  kiadásunk OTA-val.
- Minden eseményhez magától hozzáteszi az OTA-frissítés azonosítóját.
- Van benne hibabejelentés és maszkolt visszajátszás.

**A 7.2.0-s verzió, nem a legújabb 8.x:** az Expo SDK 54 ezt jelöli
tesztelt verziónak. Az iOS `useFrameworks: static` miatt egy natív pod
könnyen eltöri a buildet (lásd az App Check szakaszt), ezért itt nem
érdemes kockáztatni.

**Mit küldünk, és mit nem:** minden a `src/services/sentry.ts`-en megy át.
- Felhasználó: csak a Firebase uid, e-mail soha. `sendDefaultPii` ki van
  kapcsolva, az IP-cím tárolását a projekt beállításai tiltják. A Sentry a
  várost és az országot ettől még kiszámolná az IP-címből, ezért azt külön
  szabály törli (`$user.geo.**`).
- Képernyők: csak az útvonal alakja (`/list/[id]`), id nélkül.
- Visszajátszás: minden szöveg, kép és ikon kitakarva, így a lista tartalma
  nem kerül ki. Hiba vagy bejelentés nélkül semmi nem megy el. Ha van ilyen,
  a felvétel az előtte lévő kb. 30 másodperccel indul, és **utána is
  folytatódik** a munkamenet végéig: amíg az app 30 másodpercnél tovább
  nincs háttérben, de legfeljebb 60 percig. A 7.2.0-ban a JS oldalról nem
  lehet leállítani (a `stop()` a 8.27.0-ban jelent meg). Egy munkamenet egy
  visszajátszásnak számít a havi 50-ből.

**Ami nem hiba, az csak előzmény (breadcrumb):**
- az offline-kódok (`unavailable`, `deadline-exceeded` stb.): offline a
  bevásárlólista normális állapot;
- a `permission-denied` kijelentkezés közben;
- a saját, felhasználónak szóló hibaüzeneteink („Már van ilyen nevű
  tétel”).

Ha mind külön eseményként menne, a valódi hibák elvesznének köztük, és a
havi 5000-es keret is elfogyna.

**A Firestore-figyelők címkét kapnak** (`items`, `user-profile`), id
nélkül.
- Az első válaszuk előzményként rögzül: mennyi idő után jött, és hogy a
  telefon tárolt másolatából (`fromCache`) jött-e.
- Ha 15 másodpercen belül semmi nem jön, se a szerverről, se a tárolt
  másolatból, az app „Firestore watch stalled” figyelmeztetést küld.
  Címkénként egy futás alatt egyszer.
- Offline a tárolt másolat szinte azonnal válaszol, a Firestore pedig kb.
  10 másodperc után feladja az elérhetetlen szervert. A 15 másodperces
  csend tehát pont a „van Wi-Fi, de nincs net” esetet fogja meg, amire a
  tesztelő hibája utal.
- A hálózat állapotánál az `isInternetReachable`-t is küldjük, nem csak az
  `isConnected`-et. A kettő különbsége mutatja meg ezt az esetet.

**A hibajelentés és az elakadás „kivételként” megy el:** a
visszajátszást a Sentry csak kivételt tartalmazó eseményhez csatolja.
`warning` szintet kapnak, saját taggel (`type: user-report`,
`watch-stalled`), így szűrhetők, és nem keverednek a valódi hibák közé.

**A DSN JS-ben van** (`src/config/sentry.ts`), nem az `app.json`-ban. Az app
config a fingerprintbe számít, így ott csak új builddel lehetne cserélni,
JS-ben OTA-val is. Üres DSN-nel a Sentry kikapcsol.
