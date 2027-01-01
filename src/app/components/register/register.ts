import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-register',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './register.html',
  styleUrl: './register.css'
})
export class RegisterComponent {
  name = '';
  email = '';
  phone = '';
  password = '';
  confirmPassword = '';
  error = '';
  message = '';
  loading = false;

  constructor(private auth: AuthService) {}

  async register(): Promise<void> {
    if (this.loading) return;
    if (!this.name.trim() || !this.email.trim() || !this.phone.trim() || !this.password) {
      this.error = 'Please complete all fields.';
      this.message = '';
      return;
    }
    if (this.password !== this.confirmPassword) {
      this.error = 'The passwords do not match.';
      this.message = '';
      return;
    }
    this.loading = true;
    try {
      const problem = await this.auth.register(this.name, this.email, this.phone, this.password);
      if (problem) {
        this.error = problem;
        this.message = '';
        return;
      }
      this.error = '';
      this.message = 'Your account has been created. You can now log in.';
      this.clearForm();
    } finally {
      this.loading = false;
    }
  }

  clearForm(): void {
    this.name = '';
    this.email = '';
    this.phone = '';
    this.password = '';
    this.confirmPassword = '';
  }
}
