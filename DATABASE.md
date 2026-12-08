# IndianCoffeeMart — Database reference

> MongoDB Atlas, accessed through Mongoose. Generated from `Modal/*.js` and checked against the live cluster on 7 December 2026.

**28 collections, 294 fields.** Cluster `Cluster0`, database `test` (see §2).

---

## 1. At a glance

Document counts and index counts are what the live cluster held when this was generated.

| Collection | Model | Fields | Timestamps | Documents | Indexes | Purpose |
|---|---|---|---|---|---|---|
| `farmers` | `Farmer` | 46 | yes | 120 | 1 | Seller account |
| `traders` | `Trader` | 41 | yes | 24 | 2 | Buyer account |
| `vendors` | `Vendor` | 12 | yes | 0 | 2 | Admin-panel operator |
| `admins` | `admin` | 3 | yes | 1 | 1 | Admin login |
| `products` | `Product` | 52 | yes | 3 | 1 | A coffee lot offered for sale |
| `bids` | `Bid` | 11 | yes | 19 | 1 | A buyer's offer on a lot |
| `requirements` | `requirement` | 11 | — | 10 | 1 | Buyer “wanted” post |
| `plans` | `Plan` | 11 | yes | 2 | 1 | Subscription plan definition |
| `farmersubscriptions` | `FarmerSubscription` | 18 | yes | 25 | 3 | A seller's purchased plan |
| `tradersubscriptions` | `TraderSubscription` | 11 | yes | 12 | 1 | A buyer's purchased plan |
| `coupons` | `Coupon` | 4 | yes | 0 | 2 | Discount code |
| `payments` | `Payment` | 7 | yes | 6 | 1 | Razorpay payment record |
| `dailymarketprices` | `DailyMarketPrice` | 4 | — | 81 | 1 | Published daily rate |
| `dailymarketcategories` | `DailyMarketCategory` | 2 | yes | 6 | 1 | Grouping for daily rates |
| `marketpricetimes` | `MarketPriceTime` | 2 | yes | 1 | 1 | When daily rates may be entered |
| `bidtimes` | `Bidtime` | 2 | yes | 1 | 1 | Daily bidding window |
| `categories` | `Category` | 2 | yes | 2 | 1 | Top-level catalogue |
| `subcategories` | `Subcategory` | 5 | yes | 9 | 1 | Second level |
| `subsubcategories` | `SubSubcategory` | 7 | — | 8 | 1 | Third level |
| `weightunits` | `WeightUnit` | 1 | yes | 4 | 1 | Unit of measure |
| `otps` | `Otp` | 3 | yes | 1 | 3 | Mobile OTP |
| `emailotps` | `EmailOtp` | 4 | yes | 0 | 3 | Email OTP |
| `inappnotifications` | `InAppNotification` | 7 | yes | 17 | 7 | In-app notification |
| `banners` | `Banner` | 5 | yes | 2 | 1 | Buyer-app promo banner |
| `farmerbanners` | `farmerBanner` | 5 | yes | 2 | 1 | Seller-app promo banner |
| `favorites` | `Favorite` | 2 | yes | 24 | 2 | Saved lot |
| `deleteusers` | `DeleteUser` | 5 | yes | 0 | 1 | Legacy deletion record |
| `accountdeletionrequests` | `AccountDeletionRequest` | 11 | yes | 22 | 2 | Account deletion request |

Collection names are whatever Mongoose derives from the model name — none is set explicitly.

Totals: **29 collections, 403 documents** in database `test`.

Empty today: `coupons`, `deleteusers`, `emailotps`, `vendors`.

> **`settings` exists in the database but no model defines it.** See §2.

---

## 2. Things to know before you work on this data

Six properties of this database shape what is safe to change. None is breaking anything today.

### The production database is called `test`

`MONGO_URI` names a host but no database, so Mongoose falls back to its default, `test`. The Atlas cluster confirms it: `Cluster0 › test` holds every production collection.

Nothing is broken by this, but it misleads — anyone opening the cluster will reasonably assume `test` is scratch space and that production lives elsewhere. Renaming is a migration (dump, restore under a real name, update `MONGO_URI`, redeploy), so plan it rather than doing it in passing. At minimum, write it down so nobody drops it.

### Sellers and buyers are separate collections with near-identical shapes

`farmers` (46 fields) and `traders` (41 fields) both hold credentials, KYC documents, subscription state, `bidLimit` and an FCM token. A change to one almost always has to be repeated in the other.

They are **not** kept in step. The clearest case is `email`:

| | `farmers` | `traders` |
|---|---|---|
| `email` | `String`, optional, **not unique** | `String`, **required, unique** |
| `password` | `String`, optional | `String`, required |

So two seller accounts can share an email address, and a seller can exist with none. `Controller/Farmer.js` signs a user in with `Farmer.findOne({ email })`, which returns whichever document MongoDB reaches first.

**Before adding a unique index to `farmers.email`, check the live data for duplicates and empty values** — the index will not build otherwise.

Checked against the live data: **0 duplicate email groups, 3 documents with no email at all** across 120 farmers.

So the unique index can be added — but a unique index still rejects a second document with a *missing* field only if you make it sparse or partial. With 3 email-less farmers, use `{ unique: true, sparse: true }`, or backfill those 3 records first.

### 12 references are plain strings, so nothing enforces them

Only 17 fields declare `ref`. Another 12 name a document but are typed `String` — including `bids.userId` and `products.vendorId`, which sit on the two busiest collections.

Three consequences: Mongoose cannot `populate()` them; deleting an account leaves its bids and listings pointing at nothing; and because sellers and buyers live in different collections, **`bids.userId` alone does not tell you which collection to look in**. The code has to know from context.

**This is not hypothetical — it has already happened.** Checked against the live data:

| Collection | Field | Distinct ids | Pointing at nothing |
|---|---|---|---|
| `bids` | `userId` | 4 | **3** |
| `products` | `vendorId` | 1 | **0** |

Three of the four distinct `userId` values on `bids` match no document in `farmers` or `traders`. Those bids can never be traced back to a buyer. Repairing them means reconstructing the owner from `userName` or from the frozen `productSnapshot` — if it can be done at all.

Adding `ref` now would not fix the existing rows; it would only stop new ones. Do both: clean up, then declare the references.

### Indexes exist, but not on the collections that will grow

Counted on the live cluster: **9 collections carry an index beyond `_id`** — mostly OTP, notification and favourite lookups, plus TTL indexes that expire OTPs on their own and clear notifications after 30 days. Full list in §5.

The gap is the domain data. These hold documents and are served by `_id` alone:

| Collection | Documents | Indexes |
|---|---|---|
| `farmers` | 120 | 1 (`_id`) |
| `dailymarketprices` | 81 | 1 (`_id`) |
| `bids` | 19 | 1 (`_id`) |
| `tradersubscriptions` | 12 | 1 (`_id`) |
| `requirements` | 10 | 1 (`_id`) |
| `subcategories` | 9 | 1 (`_id`) |
| `subsubcategories` | 8 | 1 (`_id`) |
| `dailymarketcategories` | 6 | 1 (`_id`) |
| `payments` | 6 | 1 (`_id`) |
| `weightunits` | 4 | 1 (`_id`) |
| `products` | 3 | 1 (`_id`) |
| `banners` | 2 | 1 (`_id`) |
| `categories` | 2 | 1 (`_id`) |
| `farmerbanners` | 2 | 1 (`_id`) |
| `plans` | 2 | 1 (`_id`) |
| `admins` | 1 | 1 (`_id`) |
| `bidtimes` | 1 | 1 (`_id`) |
| `marketpricetimes` | 1 | 1 (`_id`) |
| `settings` | 1 | 1 (`_id`) |

`farmers` is the clearest case: **120 documents, one index.** Every sign-in runs `findOne({ email })` as a full collection scan, and so does every lookup by `mobileNumber`. `bids` is queried by `userId`, `productId` and `status`, and has none of them indexed.

At these volumes it costs nothing and nobody will notice. It stops being free well before the collections get large, and by then the queries are spread through the code. **Adding these is low-risk and worth doing early** — start with `farmers.email`, `farmers.mobileNumber`, `bids.userId`, `bids.productId`, `products.vendorId`.

### A collection exists that no model defines

`settings` holds 1 document but no file in `Modal/` creates it.

`settings` carries the same shape as `bidtimes` — `biddingStartTime` and `biddingEndTime`. The model behind it was renamed to `Bidtime` at some point, Mongoose started writing to `bidtimes`, and the original collection was left where it was.

**The application reads `bidtimes`. `settings` is stale.** Nothing breaks either way, but anyone opening the database has two plausible sources for the bidding window and no way to tell which is live. Confirm, then drop it.

### A block of KYC fields is defined but never written

Checked across every document in the live collections:

| Collection | Schema fields | Never populated |
|---|---|---|
| `farmers` | 46 | **13** |
| `traders` | 41 | **13** |
| `products` | 52 | **7** |

On `farmers` the unused set is almost entirely Aadhaar and KYC: `panImage`, `gstVerifiedData`, `currentPlanId`, `planDurationDays`, `aadhaarVerifiedAt`, `aadhaarName`, `aadhaarDob`, `aadhaarGender`, `aadhaarAddress`, `aadhaarDistrict`, `aadhaarState`, `aadhaarPhoto`, `aadhaarNumber`.

The schema, the controllers and the apps all carry this feature, but **not one document has ever stored a value in these fields**. Either the verification flow does not persist what it collects, or it has never been used in production. **Ask the business owner which** — the answer decides whether this is dead weight to remove or a broken feature to fix.

### 3 collections have no timestamps

`requirements`, `dailymarketprices`, `subsubcategories` do not set `{ timestamps: true }`, so their documents carry no record of when they were created or last changed. For `dailymarketprices` that makes it impossible to audit when a published rate was entered or edited.

### Validators are bypassed in several controllers — here is what that is actually protecting

Several controllers use `findByIdAndUpdate`, which does not run validators, instead of `save()`. The commit messages (`466f1996`, `70ddd122`, `56d5d9ce`) say this was to avoid enum errors on legacy `userType` values.

**Checked against the live data, `userType` is no longer the problem.** All 27 enum fields in the models were compared with the values actually stored:

| Collection | Field | Enum allows | Stored anyway |
|---|---|---|---|
| `farmersubscriptions` | `status` | `pending` `completed` `expired` `cancelled` | **`active`** — 9 docs |
| `plans` | `userType` | `all` `coffee_grower` `fpo_company` `trader_company` `curer_company` `other_individual` | **`Individual`** — 1 doc |

`farmers.userType` and `traders.userType` are **clean**. The real drift is 10 documents across 2 other fields — note `plans.userType` differs only by a capital letter.

So the bypass can be removed, but **fix those 10 documents first**, then restore `save()` (or `runValidators: true`) and let validation do its job again. Re-run `tools/check-enums.js` to confirm before and after.


---

## 3. How the collections relate

### Declared references (`ref`, populatable)

| From | Field | Type | To |
|---|---|---|---|
| `requirement` | `vendorId` | ObjectId | `Farmer` |
| `Bid` | `productId` | ObjectId | `Product` |
| `Farmer` | `currentPlanId` | ObjectId | `Plan` |
| `FarmerSubscription` | `farmerId` | ObjectId | `Farmer` |
| `FarmerSubscription` | `planId` | ObjectId | `Plan` |
| `Favorite` | `productId` | ObjectId | `Product` |
| `Payment` | `userId` | ObjectId | `Trader` |
| `Payment` | `productId` | ObjectId | `Product` |
| `Product` | `categoryId` | ObjectId | `Category` |
| `Product` | `subcategoryId` | ObjectId | `Subcategory` |
| `Product` | `subsubcategoryId` | ObjectId | `Subsubcategory` |
| `Product` | `weightUnitId` | ObjectId | `WeightUnit` |
| `Subcategory` | `categoryId` | ObjectId | `Category` |
| `SubSubcategory` | `categoryId` | ObjectId | `Category` |
| `SubSubcategory` | `subcategoryId` | ObjectId | `Subcategory` |
| `TraderSubscription` | `traderId` | ObjectId | `Trader` |
| `TraderSubscription` | `planId` | ObjectId | `Plan` |

### Undeclared references — ids stored as plain strings

These name another document but are typed `String` with no `ref`. Mongoose cannot populate them and MongoDB enforces nothing, so a value pointing at a deleted or non-existent document is accepted silently.

| Collection | Field | Type |
|---|---|---|
| `Bid` | `userId` | String |
| `FarmerSubscription` | `razorpayOrderId` | String |
| `FarmerSubscription` | `razorpayPaymentId` | String |
| `FarmerSubscription` | `appleProductId` | String |
| `FarmerSubscription` | `appleTransactionId` | String |
| `Favorite` | `userId` | String |
| `InAppNotification` | `userId` | String |
| `Payment` | `paymentId` | String |
| `Payment` | `orderId` | String |
| `Product` | `vendorId` | String |
| `TraderSubscription` | `razorpayOrderId` | String |
| `TraderSubscription` | `razorpayPaymentId` | String |

---

## 4. Enumerated values

Every constrained value in the database, in one place. Writing anything else fails validation — except where a controller deliberately bypasses validators (§2).

| Collection | Field | Allowed values | Default |
|---|---|---|---|
| `AccountDeletionRequest` | `userType` | `trader` · `farmer` | — |
| `AccountDeletionRequest` | `status` | `pending` · `approved` · `rejected` | `pending` |
| `requirement` | `vendorStatus` | `pending` · `accepted` · `rejected` · `completed` · `withdrawn` | `pending` |
| `Banner` | `status` | `active` · `inactive` | `inactive` |
| `Bid` | `bidType` | `NORMAL` · `LOCK` | `NORMAL` |
| `Bid` | `status` | `pending` · `vendor_accepted` · `admin_approved` · `rejected` · `inactive` · `vendor_rejected` | `pending` |
| `EmailOtp` | `userType` | `farmer` · `trader` | — |
| `Farmer` | `deletionStatus` | `active` · `pending_deletion` · `deleted` | `active` |
| `farmerBanner` | `status` | `active` · `inactive` | `inactive` |
| `FarmerSubscription` | `status` | `pending` · `completed` · `expired` · `cancelled` | `pending` |
| `FarmerSubscription` | `paymentProvider` | `razorpay` · `apple_iap` | `razorpay` |
| `FarmerSubscription` | `platform` | `android` · `ios` · `web` | — |
| `FarmerSubscription` | `paymentStatus` | `pending` · `completed` · `failed` | `pending` |
| `FarmerSubscription` | `subscriptionStatus` | `active` · `inactive` · `expired` · `cancelled` | `active` |
| `InAppNotification` | `status` | `unread` · `read` | `unread` |
| `InAppNotification` | `notifyTo` | `admin` · `customer` · `vendor` | — |
| `Payment` | `status` | `success` · `failed` | `success` |
| `Plan` | `planType` | `monthly` · `six_months` · `yearly` · `custom` | `custom` |
| `Plan` | `planFor` | `trader` · `farmer` | `trader` |
| `Plan` | `userType` | `all` · `...Object.values(USER_TYPE_VALUES)` | `all` |
| `Product` | `altitudeType` | `meter` · `feet` | `meter` |
| `Product` | `status` | `Active` · `Inactive` · `Sold` | `Inactive` |
| `Trader` | `deletionStatus` | `active` · `pending_deletion` · `deleted` | `active` |
| `TraderSubscription` | `status` | `pending` · `completed` · `failed` | `pending` |

---

## 5. Indexes

Read from the live cluster, so this is what exists rather than what the schemas ask for.

| Collection | Index | Key | Properties |
|---|---|---|---|
| `accountdeletionrequests` | `userId_1` | `{"userId":1}` | — |
| `coupons` | `couponCode_1` | `{"couponCode":1}` | unique |
| `emailotps` | `email_1` | `{"email":1}` | — |
| `emailotps` | `expiresAt_1` | `{"expiresAt":1}` | TTL, expires after 0s |
| `farmersubscriptions` | `razorpayOrderId_1` | `{"razorpayOrderId":1}` | unique |
| `farmersubscriptions` | `appleTransactionId_1` | `{"appleTransactionId":1}` | — |
| `favorites` | `userId_1_productId_1` | `{"userId":1,"productId":1}` | unique |
| `inappnotifications` | `userId_1` | `{"userId":1}` | — |
| `inappnotifications` | `notificationType_1` | `{"notificationType":1}` | — |
| `inappnotifications` | `status_1` | `{"status":1}` | — |
| `inappnotifications` | `notifyTo_1` | `{"notifyTo":1}` | — |
| `inappnotifications` | `notifyTo_1_createdAt_-1` | `{"notifyTo":1,"createdAt":-1}` | — |
| `inappnotifications` | `createdAt_1` | `{"createdAt":1}` | TTL, expires after 2592000s |
| `otps` | `mobileNumber_1` | `{"mobileNumber":1}` | — |
| `otps` | `expiresAt_1` | `{"expiresAt":1}` | — |
| `traders` | `email_1` | `{"email":1}` | unique |
| `vendors` | `email_1` | `{"email":1}` | unique |

Served by `_id` alone: `admins`, `banners`, `bids`, `bidtimes`, `categories`, `dailymarketcategories`, `dailymarketprices`, `deleteusers`, `farmerbanners`, `farmers`, `marketpricetimes`, `payments`, `plans`, `products`, `requirements`, `settings`, `subcategories`, `subsubcategories`, `tradersubscriptions`, `weightunits`.


### Declared in the schemas

| Collection | Index | Options |
|---|---|---|
| `accountdeletionrequests` | `{ userId: 1 }` | field-level |
| `coupons` | `{ couponCode: 1 }` | unique, field-level |
| `emailotps` | `{ expiresAt: 1 }` | `{ expireAfterSeconds: 0 }` |
| `emailotps` | `{ email: 1 }` | field-level |
| `farmersubscriptions` | `{ razorpayOrderId: 1 }` | unique, field-level |
| `farmersubscriptions` | `{ appleTransactionId: 1 }` | field-level |
| `favorites` | `{ userId: 1, productId: 1 }` | `{ unique: true }` |
| `inappnotifications` | `{ notifyTo: 1, createdAt: -1 }` | — |
| `inappnotifications` | `{ createdAt: 1 }` | `{ expires: 60 * 60 * 24 * 30 }` |
| `inappnotifications` | `{ userId: 1 }` | field-level |
| `inappnotifications` | `{ notificationType: 1 }` | field-level |
| `inappnotifications` | `{ status: 1 }` | field-level |
| `inappnotifications` | `{ notifyTo: 1 }` | field-level |
| `otps` | `{ expiresAt: 1 }` | `{ expireAfterSeconds: 0 }` |
| `otps` | `{ mobileNumber: 1 }` | field-level |
| `otps` | `{ expiresAt: 1 }` | field-level |
| `traders` | `{ email: 1 }` | unique, field-level |
| `vendors` | `{ email: 1 }` | unique, field-level |

`otps` and `emailotps` use TTL indexes (`expireAfterSeconds: 0`) so documents disappear at `expiresAt` without a cleanup job. `inappnotifications` expires after 30 days the same way.

Everything not listed here is served by `_id` alone.

---

## 6. Collections in detail

### Accounts

#### `farmers`

Model `Farmer`, in `Modal/Farmer.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userType` | String | default `'coffee_grower'` | — |
| `email` | String | — | — |
| `password` | String | — | — |
| `mobileNumber` | String | required | — |
| `country` | String | default `"India"` | — |
| `state` | String | required | — |
| `district` | String | required | — |
| `townVillage` | String | required | — |
| `pincode` | String | required | — |
| `address` | String | required | — |
| `termsAccepted` | Boolean | required | — |
| `firstName` | String | — | — |
| `lastName` | String | — | — |
| `aadhaarFront` | String | — | — |
| `aadhaarBack` | String | — | — |
| `businessName` | String | — | — |
| `panNumber` | String | — | — |
| `gstNumber` | String | — | — |
| `panImage` | String | — | — |
| `gstImage` | String | — | — |
| `registrationDocs` | String[] | — | — |
| `gstVerifiedData` | Object | — | — |
| `bidLimit` | Number | default `0` | — |
| `currentPlanId` | ObjectId | ref → `Plan`, default `null` | — |
| `currentPlanName` | String | default `null` | — |
| `planDurationDays` | Number | default `null` | — |
| `subscriptionStartDate` | Date | default `null` | — |
| `subscriptionEndDate` | Date | default `null` | — |
| `status` | String | default `"Inactive"` | — |
| `fcmToken` | String | default `null` | — |
| `profileData` | Mixed | default `{` | — |
| `deletionRequested` | Boolean | default `false` | — |
| `deletionRequestedAt` | Date | — | — |
| `deletionStatus` | String | default `"active"` | `active` · `pending_deletion` · `deleted` |
| `aadhaarVerified` | Boolean | default `false` | — |
| `aadhaarVerifiedAt` | Date | — | — |
| `aadhaarName` | String | — | — |
| `aadhaarDob` | String | — | — |
| `aadhaarGender` | String | — | — |
| `aadhaarAddress` | String | — | — |
| `aadhaarDistrict` | String | — | — |
| `aadhaarState` | String | — | — |
| `aadhaarPincode` | String | — | — |
| `aadhaarPhoto` | String | — | — |
| `aadhaarNumber` | String | — | — |
| `profileImage` | String | — | — |

#### `traders`

Model `Trader`, in `Modal/Trader.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userType` | String | default `'trader_company'` | — |
| `email` | String | required, unique | — |
| `password` | String | required | — |
| `mobileNumber` | String | required | — |
| `country` | String | default `"India"` | — |
| `state` | String | required | — |
| `district` | String | required | — |
| `townVillage` | String | required | — |
| `pincode` | String | required | — |
| `address` | String | required | — |
| `termsAccepted` | Boolean | required | — |
| `firstName` | String | — | — |
| `lastName` | String | — | — |
| `aadhaarFront` | String | — | — |
| `aadhaarBack` | String | — | — |
| `businessName` | String | — | — |
| `panNumber` | String | — | — |
| `gstNumber` | String | — | — |
| `panImage` | String | — | — |
| `gstImage` | String | — | — |
| `registrationDocs` | String[] | — | — |
| `gstVerifiedData` | Object | — | — |
| `bidLimit` | Number | default `5` | — |
| `status` | String | default `"Inactive"` | — |
| `fcmToken` | String | default `null` | — |
| `profileData` | Mixed | default `{` | — |
| `deletionRequested` | Boolean | default `false` | — |
| `deletionRequestedAt` | Date | — | — |
| `deletionStatus` | String | default `"active"` | `active` · `pending_deletion` · `deleted` |
| `aadhaarVerified` | Boolean | default `false` | — |
| `aadhaarVerifiedAt` | Date | — | — |
| `aadhaarName` | String | — | — |
| `aadhaarDob` | String | — | — |
| `aadhaarGender` | String | — | — |
| `aadhaarAddress` | String | — | — |
| `aadhaarDistrict` | String | — | — |
| `aadhaarState` | String | — | — |
| `aadhaarPincode` | String | — | — |
| `aadhaarPhoto` | String | — | — |
| `aadhaarNumber` | String | — | — |
| `profileImage` | String | — | — |

#### `vendors`

Model `Vendor`, in `Modal/Vendoruser.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `name` | String | required | — |
| `email` | String | required, unique | — |
| `phone` | String | required | — |
| `password` | String | required | — |
| `companyName` | String | — | — |
| `companyAddress` | String | — | — |
| `gstNumber` | String | — | — |
| `panNumber` | String | — | — |
| `businessType` | String | — | — |
| `website` | String | — | — |
| `description` | String | — | — |
| `companyLogo` | String | — | — |

#### `admins`

Model `admin`, in `Modal/Admin.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `email` | String | required | — |
| `password` | String | required | — |
| `name` | String | required | — |

### Marketplace

#### `products`

Model `Product`, in `Modal/Product.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `productTitle` | String | required | — |
| `categoryId` | ObjectId | ref → `Category` | — |
| `categoryName` | String | — | — |
| `subcategoryId` | ObjectId | ref → `Subcategory` | — |
| `subcategoryName` | String | — | — |
| `subsubcategoryId` | ObjectId | ref → `Subsubcategory` | — |
| `subsubcategoryName` | String | — | — |
| `vendorName` | String | — | — |
| `vendorId` | String | — | — |
| `weightUnitId` | ObjectId | ref → `WeightUnit` | — |
| `weightUnitName` | String | — | — |
| `quantity` | Number | — | — |
| `availableQuantity` | Number | default `0` | — |
| `pricePerUnit` | Number | — | — |
| `advancePayment` | Number | — | — |
| `postHarvestProcess` | String | — | — |
| `beanSize` | String | — | — |
| `beanShape` | String | — | — |
| `cropYear` | Number | — | — |
| `scaScore` | Number | — | — |
| `moisture` | String | — | — |
| `maxDefects` | Number | — | — |
| `minDefects` | Number | — | — |
| `packagingForShipment` | String | — | — |
| `minimumQuantity` | Number | — | — |
| `country` | String | — | — |
| `state` | String | — | — |
| `cityDistrict` | String | — | — |
| `pincode` | String | — | — |
| `talukVillage` | String | — | — |
| `address` | String | — | — |
| `Certifications` | String | — | — |
| `Cupping_Notes` | String | — | — |
| `altitude` | Number | — | — |
| `altitudeType` | String | default `"meter"` | `meter` · `feet` |
| `availableDate` | Date | — | — |
| `productImages` | [String] | default `[` | — |
| `agreeTermsAndCondition` | Boolean | default `false` | — |
| `isLocked` | Boolean | default `false` | — |
| `lockedBy` | String | default `null` | — |
| `lockExpiresAt` | Date | default `null` | — |
| `fetureProduct` | Boolean | default `false` | — |
| `productFile` | String | default `""` | — |
| `soldFile` | String | default `""` | — |
| `sellingQuantity` | Number | default `0` | — |
| `sellingDate` | Date | default `Date.now` | — |
| `bidActive` | Boolean | default `false` | — |
| `bidActivatedAt` | Date | default `null` | — |
| `productvideofile` | String | — | — |
| `status` | String | default `"Inactive"` | `Active` · `Inactive` · `Sold` |
| `isFeatured` | Boolean | default `false` | — |
| `featuredAt` | Date | default `null` | — |

#### `bids`

Model `Bid`, in `Modal/Bid.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userId` | String | required | — |
| `userName` | String | required | — |
| `productId` | ObjectId | required, ref → `Product` | — |
| `productSnapshot` | Mixed | required | — |
| `bidPricePerBag` | Number | required | — |
| `quantityBags` | Number | required | — |
| `advanceAmount` | Number | required | — |
| `totalAmount` | Number | required | — |
| `dueAmount` | Number | required | — |
| `bidType` | String | default `"NORMAL"` | `NORMAL` · `LOCK` |
| `status` | String | default `"pending"` | `pending` · `vendor_accepted` · `admin_approved` · `rejected` · `inactive` · `vendor_rejected` |

#### `requirements`

Model `requirement`, in `Modal/Addrequirement.js`. **No timestamps.**

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `vendorId` | ObjectId | required, ref → `Farmer` | — |
| `refre` | String | default `"farmer"` | — |
| `offeredQuantity` | Number | default `0` | — |
| `offeredPricePerUnit` | Number | default `0` | — |
| `note` | String | default `""` | — |
| `inventoryAdded` | Boolean | default `false` | — |
| `rejectionMessage` | String | default `""` | — |
| `vendorStatus` | String | default `"pending"` | `pending` · `accepted` · `rejected` · `completed` · `withdrawn` |
| `createdAt` | Date | default `Date.now` | — |
| `updatedAt` | Date | default `Date.now` | — |
| `acceptedAt` | Date | default `null` | — |

### Monetisation

#### `plans`

Model `Plan`, in `Modal/Plan.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `planImage` | String | default `""` | — |
| `planName` | String | required | — |
| `planDescription` | String | default `""` | — |
| `count` | Number | default `0` | — |
| `subscriptionAdded` | Boolean | default `false` | — |
| `price` | Number | default `0` | — |
| `durationDays` | Number | default `365` | — |
| `planType` | String | default `"custom"` | `monthly` · `six_months` · `yearly` · `custom` |
| `isActive` | Boolean | default `true` | — |
| `planFor` | String | default `"trader"` | `trader` · `farmer` |
| `userType` | String | default `"all"` | `all` · `...Object.values(USER_TYPE_VALUES)` |

#### `farmersubscriptions`

Model `FarmerSubscription`, in `Modal/FarmerSubscription.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `farmerId` | ObjectId | required, ref → `Farmer` | — |
| `planId` | ObjectId | required, ref → `Plan` | — |
| `planName` | String | default `""` | — |
| `amount` | Number | default `0` | — |
| `bidLimitCount` | Number | required | — |
| `startDate` | Date | default `Date.now` | — |
| `endDate` | Date | — | — |
| `razorpayOrderId` | String | required, unique | — |
| `razorpayPaymentId` | String | default `null` | — |
| `razorpaySignature` | String | default `null` | — |
| `status` | String | default `"pending"` | `pending` · `completed` · `expired` · `cancelled` |
| `paymentProvider` | String | default `"razorpay"` | `razorpay` · `apple_iap` |
| `platform` | String | — | `android` · `ios` · `web` |
| `paymentStatus` | String | default `"pending"` | `pending` · `completed` · `failed` |
| `subscriptionStatus` | String | default `"active"` | `active` · `inactive` · `expired` · `cancelled` |
| `appleProductId` | String | — | — |
| `appleTransactionId` | String | indexed | — |
| `appleReceipt` | String | — | — |

#### `tradersubscriptions`

Model `TraderSubscription`, in `Modal/TraderSubscription.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `traderId` | ObjectId | required, ref → `Trader` | — |
| `planId` | ObjectId | required, ref → `Plan` | — |
| `planName` | String | required | — |
| `amount` | Number | required | — |
| `bidCount` | Number | required | — |
| `razorpayOrderId` | String | required | — |
| `razorpayPaymentId` | String | default `null` | — |
| `razorpaySignature` | String | default `null` | — |
| `status` | String | default `"pending"` | `pending` · `completed` · `failed` |
| `durationDays` | Number | default `30` | — |
| `expiresAt` | Date | default `null` | — |

#### `coupons`

Model `Coupon`, in `Modal/Coupon.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `couponName` | String | required | — |
| `couponCode` | String | required, unique | — |
| `discount` | Number | default `0` | — |
| `description` | String | default `""` | — |

#### `payments`

Model `Payment`, in `Modal/Payment.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userId` | ObjectId | required, ref → `Trader` | — |
| `productId` | ObjectId | ref → `Product` | — |
| `amount` | Number | required | — |
| `paymentId` | String | — | — |
| `orderId` | String | — | — |
| `status` | String | default `"success"` | `success` · `failed` |
| `purpose` | String | default `"LOCK_BID"` | — |

### Market prices

#### `dailymarketprices`

Model `DailyMarketPrice`, in `Modal/Dailymarketprice.js`. **No timestamps.**

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `dailycategoryName` | String | — | — |
| `unitType` | String | default `""` | — |
| `price` | Number | — | — |
| `tc` | String | default `""` | — |

#### `dailymarketcategories`

Model `DailyMarketCategory`, in `Modal/Dailynarketcategory.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `categoryName` | String | required | — |
| `dailycategoryName` | String | required | — |

#### `marketpricetimes`

Model `MarketPriceTime`, in `Modal/MarketPriceTime.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `time` | String | default `"14:00"` | — |
| `updatedBy` | String | default `""` | — |

#### `bidtimes`

Model `Bidtime`, in `Modal/BidTime.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `biddingStartTime` | String | default `"11:00"` | — |
| `biddingEndTime` | String | default `"20:00"` | — |

### Catalogue

#### `categories`

Model `Category`, in `Modal/Category.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `Categoryname` | String | required | — |
| `Categoryimage` | String | — | — |

#### `subcategories`

Model `Subcategory`, in `Modal/Subcategory.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `categoryId` | ObjectId | required, ref → `Category` | — |
| `categoryName` | String | required | — |
| `subcategoryName` | String | required | — |
| `subsubcategoryName` | String | — | — |
| `subcategoryImage` | String | — | — |

#### `subsubcategories`

Model `SubSubcategory`, in `Modal/Subsubcategory.js`. **No timestamps.**

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `categoryId` | ObjectId | required, ref → `Category` | — |
| `categoryName` | String | required | — |
| `subcategoryId` | ObjectId | required, ref → `Subcategory` | — |
| `subcategoryName` | String | required | — |
| `subsubcategoryName` | String | required | — |
| `subsubcategoryImage` | String | default `""` | — |
| `createdAt` | Date | default `Date.now` | — |

#### `weightunits`

Model `WeightUnit`, in `Modal/Weightunit.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `weightUnitName` | String | required | — |

### Auth and messaging

#### `otps`

Model `Otp`, in `Modal/Otp.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `mobileNumber` | String | required, indexed | — |
| `otp` | String | required | — |
| `expiresAt` | Date | required, indexed, default `() => new Date(Date.now() + 30 * 1000)` | — |

#### `emailotps`

Model `EmailOtp`, in `Modal/EmailOtp.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `email` | String | required, indexed | — |
| `otp` | String | required | — |
| `userType` | String | required | `farmer` · `trader` |
| `expiresAt` | Date | required, default `() => new Date(Date.now() + 10 * 60 * 1000)` | — |

#### `inappnotifications`

Model `InAppNotification`, in `Modal/Notification.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userId` | String | indexed | — |
| `notificationType` | String | indexed | — |
| `thumbnailTitle` | String | — | — |
| `message` | String | required | — |
| `status` | String | indexed, default `"unread"` | `unread` · `read` |
| `metaData` | Object | default `{` | — |
| `notifyTo` | String | required, indexed | `admin` · `customer` · `vendor` |

#### `banners`

Model `Banner`, in `Modal/Banner.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `title` | String | required | — |
| `description` | String | — | — |
| `imageUrl` | String | — | — |
| `videoUrl` | String | — | — |
| `status` | String | default `'inactive'` | `active` · `inactive` |

#### `farmerbanners`

Model `farmerBanner`, in `Modal/Farmerbanner.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `title` | String | required | — |
| `description` | String | — | — |
| `imageUrl` | String | — | — |
| `videoUrl` | String | — | — |
| `status` | String | default `'inactive'` | `active` · `inactive` |

### Supporting

#### `favorites`

Model `Favorite`, in `Modal/Favurite.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userId` | String | — | — |
| `productId` | ObjectId | required, ref → `Product` | — |

#### `deleteusers`

Model `DeleteUser`, in `Modal/Deleteuser.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userName` | String | required | — |
| `userMobileNumber` | String | required | — |
| `email` | String | required | — |
| `type` | String | — | — |
| `reason` | String | — | — |

#### `accountdeletionrequests`

Model `AccountDeletionRequest`, in `Modal/AccountDeletionRequest.js`. Mongoose adds `createdAt` and `updatedAt`.

| Field | Type | Constraints | Allowed values |
|---|---|---|---|
| `userId` | ObjectId | required, indexed | — |
| `userType` | String | required | `trader` · `farmer` |
| `userEmail` | String | — | — |
| `userName` | String | — | — |
| `reason` | String | — | — |
| `status` | String | default `"pending"` | `pending` · `approved` · `rejected` |
| `requestedAt` | Date | default `Date.now` | — |
| `approvedAt` | Date | — | — |
| `approvedBy` | String | — | — |
| `rejectionReason` | String | — | — |
| `deletedAt` | Date | — | — |
