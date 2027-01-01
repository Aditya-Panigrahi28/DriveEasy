import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-forgot-password',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './forgot-password.html',
  styleUrl: './forgot-password.css'
})
export class ForgotPasswordComponent {
  email = '';
  loading = false;
  message = '';
  error = '';

  constructor(private auth: AuthService) {}

  async submit(): Promise<void> {
    if (this.loading) return;
    this.error = '';
    this.message = '';
    if (!this.email.trim()) {
      this.error = 'Enter the email address associated with your account.';
      return;
    }
    this.loading = true;
    try {
      this.message = await this.auth.requestPasswordReset(this.email);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Password recovery is temporarily unavailable.';
    } finally {
      this.loading = false;
    }
  }
}
