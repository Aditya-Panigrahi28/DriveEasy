import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-reset-password',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './reset-password.html',
  styleUrl: './reset-password.css'
})
export class ResetPasswordComponent {
  token = '';
  password = '';
  confirmPassword = '';
  loading = false;
  message = '';
  error = '';
  passwordVisible = false;

  constructor(private route: ActivatedRoute, private location: Location, private auth: AuthService) {
    const fragment = this.route.snapshot.fragment || '';
    this.token = new URLSearchParams(fragment).get('token') || '';
    if (!/^[A-Za-z0-9_-]{40,50}$/.test(this.token)) {
      this.error = 'This password reset link is invalid or has expired. Request a new link.';
      this.token = '';
    } else {
      // Remove the bearer token from the visible address bar and future referrers.
      this.location.replaceState('/reset-password');
    }
  }

  togglePasswordVisibility(): void {
    this.passwordVisible = !this.passwordVisible;
  }

  async submit(): Promise<void> {
    if (this.loading || !this.token) return;
    this.error = '';
    this.message = '';
    if (this.password.length < 10 || this.password.length > 72) {
      this.error = 'Your password must contain 10–72 characters.';
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error = 'The passwords do not match.';
      return;
    }
    this.loading = true;
    try {
      this.message = await this.auth.resetPassword(this.token, this.password);
      this.token = '';
      this.password = '';
      this.confirmPassword = '';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Your password could not be reset. Request a new link.';
    } finally {
      this.loading = false;
    }
  }
}
