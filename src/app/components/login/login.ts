import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';
@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class LoginComponent {
  email = '';
  password = '';
  passwordVisible = false;
  loading = false;
  error = '';
  success = '';
  constructor(private auth: AuthService, private router: Router, private route: ActivatedRoute) {
    if (this.route.snapshot.queryParamMap.get('reset') === 'success') {
      this.success = 'Your password has been reset. Sign in with your new password.';
    }
  }
  togglePasswordVisibility(): void {
    this.passwordVisible = !this.passwordVisible;
  }
  async login(): Promise<void> {
    if (this.loading) return;
    if (this.email.trim() === '' || this.password === '') {
      this.error = 'Please enter your email and password.';
      return;
    }
    this.loading = true;
    this.error = '';
    try {
      const success = await this.auth.login(this.email, this.password);
      if (success) {
        const requested = this.route.snapshot.queryParamMap.get('returnUrl');
        const destination = requested && requested.startsWith('/') && !requested.startsWith('//') ? requested : '/home';
        await this.router.navigateByUrl(destination);
      } else {
        this.error = this.auth.lastError || 'The email or password is incorrect.';
      }
    } finally {
      this.loading = false;
    }
  }
}
