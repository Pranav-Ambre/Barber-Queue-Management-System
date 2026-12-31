# Barber Queue Management System

A modern, full-stack barber shop management and queue booking platform designed to simplify appointment scheduling, streamline shop operations, and improve the customer experience.

**Developed and maintained by Pranav Ambre**

<p align="center">
  <a href="https://barber-queue-management-system-fron.vercel.app/">
    <strong>Live Application</strong>
  </a>
  &nbsp; • &nbsp;
  <a href="https://barber-queue-management-system-backend.onrender.com/api/health">
    <strong>API Health</strong>
  </a>
</p>

---

## Overview

The Barber Queue Management System is a full-stack web application that provides a centralized platform for customers and barber shop administrators.

Customers can discover barber shops, manage their profiles, book appointments, track queue-related updates, and interact with shops. Administrators can manage shop operations, bookings, customer interactions, notifications, and business activities through dedicated management features.

The platform is built with a React frontend, a Node.js and Express backend, and a MySQL database.

## Features

### Customer Features

- Secure registration and authentication using email OTP verification.
- Password reset through email OTP.
- Browse available barber shops.
- View shop details, services, and availability.
- Book and manage appointments.
- Access booking information and notifications.
- Submit reviews and ratings.
- Manage personal profile information.
- Submit complaints and customer enquiries.
- Receive booking and account-related email notifications.

### Admin & Shop Management

- Dedicated administrative functionality.
- Manage shop information and profiles.
- Manage bookings and appointment operations.
- Handle customer complaints and enquiries.
- Manage shop notifications.
- Configure shop availability and closure-related operations.
- Manage services and shop-related information.
- Monitor queue and scheduled booking operations.

### Platform Features

- Real-time updates using Server-Sent Events (SSE).
- Background email processing with a database-backed mail queue.
- Scheduled queue processing.
- Automated suspension monitoring.
- Cloud-based image uploads and storage.
- AI-assisted complaint email drafting.
- API rate limiting and security middleware.
- Input validation and centralized error handling.
- Database migrations and schema management.

## Technology Stack

| Category                | Technologies                     |
| ----------------------- | -------------------------------- |
| Frontend                | React 19, Vite 8                 |
| Routing                 | React Router 7                   |
| Styling                 | Tailwind CSS 3                   |
| HTTP Client             | Axios                            |
| Backend                 | Node.js, Express 5               |
| Database                | MySQL 8+                         |
| Authentication          | JWT, bcryptjs, Email OTP         |
| Validation              | Zod                              |
| Email Service           | Brevo Transactional Email API    |
| Image Storage           | Cloudinary                       |
| AI Integration          | Groq API                         |
| Real-time Communication | Server-Sent Events (SSE)         |
| Security                | Helmet, CORS, Express Rate Limit |
| Deployment              | Vercel, Render                   |
| Version Control         | Git, GitHub                      |

## System Architecture

```text
                  CUSTOMER / ADMIN
                         |
                         v
                 React Frontend
                    (Vercel)
                         |
                    HTTPS / API
                         |
                         v
                 Express Backend
                    (Render)
                         |
          +--------------+--------------+
          |              |              |
          v              v              v
       MySQL         Cloudinary       Brevo
      (Railway)       Storage       Email API
          |
          v
    Background Workers
          |
    +-----+----------------+
    |                      |
    v                      v
 Email Processing    Scheduled Queue
```

## Project Structure

```text
Barber-Queue-Management-System/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── context/
│   │   ├── services/
│   │   └── ...
│   ├── .env.example
│   └── package.json
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── jobs/
│   │   └── server.js
│   ├── .env.example
│   └── package.json
│
├── database/
│   └── schema.sql
│
└── README.md
```

## Getting Started

Follow these instructions to run the project locally.

### Prerequisites

Make sure the following tools and services are available:

- Node.js 20 or later
- npm
- MySQL 8 or compatible MySQL server
- Git
- Code editor such as Visual Studio Code

External service accounts required for corresponding functionality:

- Cloudinary
- Brevo
- Groq (optional)

### 1. Clone the Repository

```bash
git clone https://github.com/Pranav-Ambre/Barber-Queue-Management-System.git
```

Navigate into the project:

```bash
cd Barber-Queue-Management-System
```

### 2. Configure the Database

1. Start your MySQL server.
2. Open MySQL Workbench or your preferred MySQL client.
3. Create a database:

```sql
CREATE DATABASE barber_queue;
```

4. Import the database schema:

```sql
SOURCE database/schema.sql;
```

Make sure your MySQL user has the necessary database permissions.

### 3. Configure the Backend

Navigate to the backend directory:

```bash
cd backend
```

Install dependencies:

```bash
npm install
```

Create your environment file:

```bash
copy .env.example .env
```

Open `backend/.env` and configure the following variables:

```env
PORT=4000

CLIENT_URL=http://localhost:5173

JWT_SECRET=your_secure_random_secret

DB_HOST=localhost
DB_PORT=3306
DB_NAME=barber_queue
DB_USER=root
DB_PASSWORD=your_mysql_password

# Brevo Transactional Email API
BREVO_API_KEY=your_brevo_api_key
EMAIL_FROM_NAME=Your_Sender_Name
EMAIL_FROM_EMAIL=your_verified_sender_email

# Email configuration
ADMIN_EMAIL=your_admin_email
OTP_TTL_MINUTES=5

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

# Development OTP fallback
ALLOW_DEV_OTP=false

# Optional Groq AI integration
GROQ_API_KEY=
GROQ_MODEL=llama-3.3-70b-versatile

# Shop listing cache
SHOP_LIST_CACHE_TTL_MS=30000
```

Replace the example values with your actual credentials.

**Security:** Never commit your `.env` file, API keys, database passwords, or JWT secrets to GitHub.

### 4. Start the Backend

Development mode:

```bash
npm run dev
```

Production mode:

```bash
npm start
```

Backend runs locally at:

```text
http://localhost:4000
```

Health-check endpoint:

```text
http://localhost:4000/api/health
```

### 5. Configure the Frontend

Open a new terminal from the project root:

```bash
cd frontend
```

Install dependencies:

```bash
npm install
```

Create the frontend environment file:

```bash
copy .env.example .env
```

Configure:

```env
VITE_API_URL=/api
```

The Vite development proxy forwards API requests to the local backend.

### 6. Start the Frontend

```bash
npm run dev
```

Open:

```text
http://localhost:5173
```

The application should now be accessible locally.

## API Overview

The backend exposes REST API endpoints under the `/api` prefix.

| Route Prefix         | Responsibility                     |
| -------------------- | ---------------------------------- |
| `/api/health`        | Backend and database health check  |
| `/api/auth`          | Authentication and OTP operations  |
| `/api/shops`         | Shop information and management    |
| `/api/bookings`      | Appointment and booking operations |
| `/api/reviews`       | Customer reviews                   |
| `/api/admin`         | Administrative operations          |
| `/api/profile`       | Customer profile management        |
| `/api/notifications` | Notifications                      |
| `/api/complaints`    | Customer complaints                |
| `/api/uploads`       | Image upload operations            |
| `/api/schemes`       | Shop schemes                       |
| `/api/events`        | Real-time event communication      |

The API uses JSON request and response formats where applicable. Protected endpoints require valid authentication.

## Deployment

The application is deployed using separate frontend, backend, database, and external service providers.

| Component      | Platform      |
| -------------- | ------------- |
| Frontend       | Vercel        |
| Backend        | Render        |
| Database       | Railway MySQL |
| Email Delivery | Brevo         |
| Image Storage  | Cloudinary    |
| AI Integration | Groq          |

### Live URLs

**Frontend**

https://barber-queue-management-system-fron.vercel.app/

**Backend**

https://barber-queue-management-system-backend.onrender.com

**Backend Health Check**

https://barber-queue-management-system-backend.onrender.com/api/health

### Production Environment Configuration

**Frontend – Vercel**

```env
VITE_API_URL=https://barber-queue-management-system-backend.onrender.com/api
```

**Backend – Render**

Configure the following environment variables in the Render dashboard:

- `NODE_ENV=production`
- `CLIENT_URL` — your deployed frontend URL
- `JWT_SECRET`
- `DB_HOST`
- `DB_PORT`
- `DB_NAME`
- `DB_USER`
- `DB_PASSWORD`
- `BREVO_API_KEY`
- `EMAIL_FROM_NAME`
- `EMAIL_FROM_EMAIL`
- `ADMIN_EMAIL`
- `OTP_TTL_MINUTES`
- `ALLOW_DEV_OTP=false`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `GROQ_API_KEY` (optional)
- `GROQ_MODEL`
- `SHOP_LIST_CACHE_TTL_MS`

Use the actual production credentials and connection details. Do not expose sensitive values in the repository.

## Security Considerations

The application incorporates multiple security measures:

- JWT-based authentication.
- Password hashing using bcryptjs.
- OTP-based email verification.
- API rate limiting.
- Security headers using Helmet.
- Configurable CORS policies.
- Request validation using Zod.
- Environment-based secret management.
- Restricted file upload handling.
- Centralized error handling.

For production deployments, use strong secrets, restrict allowed frontend origins, and keep all service credentials server-side.

## Available Backend Scripts

Run these commands from the `backend` directory.

| Command           | Description                      |
| ----------------- | -------------------------------- |
| `npm run dev`     | Start development server         |
| `npm start`       | Start production server          |
| `npm run build`   | Check backend entry-point syntax |
| `npm run migrate` | Run database migrations          |
| `npm test`        | Run backend tests                |

## Available Frontend Scripts

Run these commands from the `frontend` directory.

| Command           | Description                   |
| ----------------- | ----------------------------- |
| `npm run dev`     | Start Vite development server |
| `npm run build`   | Build production frontend     |
| `npm run preview` | Preview production build      |
| `npm run lint`    | Run Oxlint                    |

## Troubleshooting

**1. Database connection failed**

- Verify MySQL is running.
- Check database host, port, username, and password.
- Confirm the database exists.
- Verify remote database access permissions when deployed.

**2. OTP emails are not arriving**

- Check the Brevo API key.
- Verify the sender email in Brevo.
- Check transactional email permissions.
- Review backend logs for email delivery errors.
- Check recipient spam folders and Brevo delivery logs.

**3. Frontend cannot connect to backend**

- Verify `VITE_API_URL`.
- Check backend deployment status.
- Confirm `CLIENT_URL` matches the deployed frontend origin.
- Inspect browser console and network errors.

**4. Image upload failed**

- Verify Cloudinary credentials.
- Check backend upload validation and file size restrictions.
- Inspect backend logs.

**5. First request is slow**

The free Render instance may sleep after inactivity. Its first request after sleeping can take longer while the service starts.

## Author

**Pranav Ambre**

Full-Stack Developer

GitHub: https://github.com/Pranav-Ambre

---

<p align="center">
  <strong>Barber Queue Management System</strong>
  <br/>
  Built to make barber shop booking and queue management simpler.
</p>
