import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { User } from '../models/user.model';
import type { Observable } from 'rxjs';

interface AuthResponse {
  user: User;
}

interface MessageResponse {
  message: string;
}

interface ErrorResponse {
  error?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private currentUser: User | null = null;
  private initialization: Promise<void> | null = null;
  lastError = '';

  constructor(private http: HttpClient) {}

  initialize(): Promise<void> {
    if (this.initialization) return this.initialization;
    this.clearLegacyBrowserCredentials();
    this.initialization = this.request(this.http.get<AuthResponse>('/api/auth/me', { withCredentials: true }))
      .then(response => {
        this.currentUser = this.isUser(response?.user) ? response.user : null;
      })
      .catch(() => {
        this.currentUser = null;
      });
    return this.initialization;
  }

  private clearLegacyBrowserCredentials(): void {
    // Run once when moving from the old plaintext-browser-auth demo to server auth.
    // New demo bookings remain local, so never clear them again on later page loads.
    const migrationKey = 'de_server_auth_migration_v1';
    try {
      if (localStorage.getItem(migrationKey) === 'done') return;
      for (const key of ['de_users', 'de_currentUser', 'de_bookings', 'de_cars', 'de_drivers']) {
        localStorage.removeItem(key);
      }
      localStorage.setItem(migrationKey, 'done');
    } catch { /* The server session remains authoritative if browser storage is disabled. */ }
  }

  private request<T>(observable: Observable<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      observable.subscribe({
        next: value => {
          if (settled) return;
          settled = true;
          resolve(value);
        },
        error: error => {
          if (settled) return;
          settled = true;
          reject(error);
        },
        complete: () => {
          if (settled) return;
          settled = true;
          reject(new Error('The server returned an empty response.'));
        }
      });
    });
  }

  private isUser(value: unknown): value is User {
    if (!value || typeof value !== 'object') return false;
    const user = value as Partial<User>;
    return Number.isSafeInteger(user.id) && Number(user.id) > 0 &&
      typeof user.name === 'string' && typeof user.email === 'string' &&
      typeof user.phone === 'string' && !('password' in user);
  }

  private responseError(error: unknown, fallback: string): string {
    if (error && typeof error === 'object') {
      const candidate = error as { error?: ErrorResponse; status?: number; message?: string };
      const serverMessage = candidate.error?.error;
      if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage;
      if (candidate.status === 0) return 'Cannot connect to DriveEasy. Start the API server and try again.';
    }
    return fallback;
  }

  async login(email: string, password: string): Promise<boolean> {
    this.lastError = '';
    try {
      const response = await this.request(this.http.post<AuthResponse>('/api/auth/login', {
        email: email.trim().toLowerCase(), password
      }, { withCredentials: true }));
      if (!this.isUser(response?.user)) {
        this.lastError = 'The server returned an invalid account response.';
        return false;
      }
      this.currentUser = response.user;
      return true;
    } catch (error) {
      this.lastError = this.responseError(error, 'The email or password is incorrect.');
      return false;
    }
  }

  async register(name: string, email: string, phone: string, password: string): Promise<string> {
    const cleanName = name.trim().replace(/\s+/g, ' ');
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPhone = phone.replace(/\D/g, '');
    if (cleanName.length < 2 || cleanName.length > 80 || !/^[\p{L}\p{M} .'-]+$/u.test(cleanName)) {
      return 'Enter a valid name (2–80 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      return 'Enter a valid email address.';
    }
    if (!/^[6-9]\d{9}$/.test(normalizedPhone)) return 'Enter a valid 10-digit Indian mobile number.';
    if (password.length < 10 || password.length > 72) return 'Password must contain 10–72 characters.';
    try {
      const response = await this.request(this.http.post<MessageResponse>('/api/auth/register', {
        name: cleanName, email: normalizedEmail, phone: normalizedPhone, password
      }, { withCredentials: true }));
      return typeof response?.message === 'string' ? '' : 'Your account was created, but the server response was incomplete.';
    } catch (error) {
      return this.responseError(error, 'Your account could not be created. Please try again.');
    }
  }

  async requestPasswordReset(email: string): Promise<string> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
      throw new Error('Enter a valid email address.');
    }
    try {
      const response = await this.request(this.http.post<MessageResponse>('/api/auth/forgot-password', {
        email: normalizedEmail
      }, { withCredentials: true }));
      return response.message;
    } catch (error) {
      throw new Error(this.responseError(error, 'Password recovery is temporarily unavailable. Please try again.'));
    }
  }

  async resetPassword(token: string, password: string): Promise<string> {
    try {
      const response = await this.request(this.http.post<MessageResponse>('/api/auth/reset-password', {
        token, password
      }, { withCredentials: true }));
      // The server invalidates every active session after a password reset.
      this.currentUser = null;
      return response.message;
    } catch (error) {
      throw new Error(this.responseError(error, 'Your password could not be reset. Request a new link and try again.'));
    }
  }

  async logout(): Promise<void> {
    this.currentUser = null;
    try {
      await this.request(this.http.post<void>('/api/auth/logout', {}, { withCredentials: true }));
    } catch {
      // The UI is signed out locally. The server session still expires automatically.
    }
  }

  getUser(): User | null {
    return this.currentUser ? { ...this.currentUser } : null;
  }

  isLoggedIn(): boolean {
    return this.currentUser !== null;
  }
}
