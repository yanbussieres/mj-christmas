# Le camping à MJ

Site personnel en français canadien : Noël du campeur, anniversaire, montage HyperFrames, cadeaux, sudokus et conversation privée.

## Décision actuelle

Cloudflare remplace GitHub Pages à la demande de Yan. Application native Void (Better Auth, Drizzle/D1, courriels et WebSockets/Durable Objects), compilation Vite+ et publication avec `cf`. Le domaine est `camping.christmas`; les DNS sont hébergés chez Cloudflare, le registraire reste Namecheap.

Deux comptes seulement : MJ et Yan. L’inscription publique est désactivée. Les mots de passe sont choisis par liens temporaires; aucun mot de passe ou certificat-cadeau échangeable n’est dans le dépôt.

## Développement

```sh
vp install
vpx void prepare
vp run dev
```

Déclarer `OWNER_EMAIL` et `MJ_EMAIL` dans le fichier local `.env`. Void intercepte les courriels en développement dans sa boîte locale; il n’envoie pas de courriels réels.

```sh
vp check
vp test
vp run build
cf deploy --prebuilt --mode production --dry-run
cf deploy --prebuilt --mode production
```

`void.config.ts` est la source de configuration native. Void produit le format Cloudflare Build Output dans `.cloudflare/output/v1`, que `cf` publie directement. Ne pas ajouter un second runtime Cloudflare à Vite.

## Données et publication

Générer les migrations avec `vpx void db generate`, examiner les fichiers `db/migrations`, puis les appliquer avec `cf d1 migrations apply` sur la base configurée avant publication. Conserver `void.lock.json` et l’ordre des migrations Durable Objects.

Les secrets de production sont fournis par `cf`, jamais dans le dépôt. `ACCOUNT_SETUP_TOKEN` est temporaire : retirer ce secret après la création des deux comptes et l’envoi de leurs liens de configuration. Les courriels utilisent `cadeaux@camping.christmas`.

La demande de restaurant envoie une date souhaitée à Yan; elle ne confirme pas une réservation. Yan s’occupe de réserver et de payer. Le certificat original La Revanche reste privé.

Les originaux `photo-mj/` sont ignorés; `public/photos` contient les sélections optimisées sans métadonnées EXIF. L’écran de connexion protège les fonctions privées, pas l’accès direct aux photos publiques.

Les vérifications GitHub s’exécutent sur `main`. La publication Cloudflare est effectuée avec `cf` depuis le poste authentifié; les commits sont conventionnels, directement sur `main`, conformément à la demande de Yan.
