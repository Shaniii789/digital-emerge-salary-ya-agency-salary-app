# Digital Emerge Salary

**Digital Emerge Salary** is an automated employee salary, attendance, late arrival deduction, and monthly payroll management system built for business owners managing multiple digital departments: **E-Commerce**, **Facebook**, and **YouTube Automation**.

---

## 🌟 Key Features

1. **Department Management**:
   - 3 Pre-configured core departments: **E-Commerce**, **Facebook**, and **YouTube Automation**.
   - Create, edit, rename, and activate/deactivate departments.
   - Separate headcount and payroll summaries for each department.

2. **Attendance & Automatic 15-Minute Grace Calculation**:
   - **Daily shift duration**: 8 Hours (default 09:00 AM - 05:00 PM).
   - **Monthly calculation basis**: 30 days (`Daily Salary = Monthly / 30`, `Hourly = Daily / 8`, `Per-Minute = Hourly / 60`).
   - **Confirmed 15-Minute Late Arrival Grace Period**:
     - *Arrival 09:00 AM - 09:15 AM*: **Rs. 0 deduction** (100% free grace period).
     - *Arrival 09:20 AM*: Deduct 5 minutes (`20 - 15 = 5 mins`).
     - *Arrival 09:30 AM*: Deduct 15 minutes (`30 - 15 = 15 mins`).
     - *Arrival 10:00 AM*: Deduct 45 minutes (`60 - 15 = 45 mins`).
   - **Full-Day Absence**: 1 daily salary deduction.
   - **Half-Day**: 0.5 daily salary deduction.
   - **Paid Leave / Approved Holidays**: No deduction.
   - **Unpaid Leave**: 1 daily salary deduction.
   - **Unmarked Records**: Never trigger automatic salary deductions.
   - **Audit Corrections**: Update past dates with mandatory audit reason logging.

3. **Payroll & Pakistani Rupee (PKR / Rs.) Arithmetic**:
   - Real decimal financial math.
   - Net Payable Salary = `Gross - Attendance Deductions - Advances - Other Deductions + Bonuses + Overtime`.
   - Monthly workflow: `Draft` ➔ `Approved` ➔ `Paid`.
   - Security PIN (Default: `1234`) required to reopen locked payroll months.
   - High-fidelity **A4 Printable / PDF Payslip** and **CSV Exports**.

4. **Salary Advances & Adjustments**:
   - Record medical/emergency salary advances, performance bonuses, other allowances, and manual deductions.
   - Tracks ongoing outstanding advance balances per employee.
   - Supports Bank Transfer (Meezan, Alfalah, etc.), JazzCash, Easypaisa, and Cash.

5. **Demo Data Controls**:
   - Pre-loaded sample employees and attendance cases demonstrating each rule.
   - 1-click **Clear All Demo Data** and **Reset to Fresh Demo** in Settings.

---

## 📱 Progressive Web App (PWA) on Android

This application is fully PWA compliant with a standalone manifest and service worker.

### How to Install on Android:
1. Open the application URL in Google Chrome on your Android smartphone.
2. Tap the **"Install PWA"** button in the top header, OR tap Chrome's three dots (`⋮`) menu.
3. Select **"Add to Home screen"** or **"Install App"**.
4. The **Digital Emerge Salary** icon will be added to your Android app drawer and home screen.
5. Tap the icon to launch in full standalone native view without browser URL bars.

---

## 🛠️ Native Android APK Build & Signing (Capacitor + Android Studio)

The codebase includes `capacitor.config.ts` pre-configured with:
- App ID: `com.digitalemerge.salary`
- App Name: `Digital Emerge Salary`
- Web Directory: `dist`

### Step-by-Step Instructions to Build Signed APK:

#### 1. Install Capacitor Tools
```bash
npm install @capacitor/core
npm install -D @capacitor/cli @capacitor/android
```

#### 2. Build Web Assets
```bash
npm run build
```

#### 3. Add Android Platform
```bash
npx cap add android
```

#### 4. Sync Assets
```bash
npx cap sync android
```

#### 5. Open in Android Studio
```bash
npx cap open android
```

#### 6. Generate Signed Release APK in Android Studio:
1. In Android Studio, go to the top menu and select **Build > Generate Signed Bundle / APK...**
2. Choose **APK** and click **Next**.
3. Under **Key store path**, click **Create new...** to create a signing keystore (or choose an existing `.jks` file).
4. Enter password, alias name, and owner validity details.
5. Choose destination folder, select **release** build variant.
6. Check both signature versions:
   - **V1 (Jar Signature)**
   - **V2 (Full APK Signature)**
7. Click **Finish**.
8. Android Studio compiles and outputs `app-release.apk` ready for sideloading or distribution to business smartphones.

---

## 🔒 Security & Local Database

- All employee records, attendance check-ins, and adjustments are stored persistently in browser IndexedDB/LocalStorage.
- Download full offline JSON backups via **Settings > Download Database Backup (JSON)**.
- Restore from backup at any time via **Settings > Restore from Backup File**.
- Timezone is locked to **Asia/Karachi** (UTC+5).
