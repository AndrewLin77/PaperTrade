// Create Account, Log In, Log Out (spec 2.1–2.3, Figures 3.3, 3.5).
import { test, expect, JOE, sql, loginWithForm } from './helpers/test';

const NEW = { email: 'joe2@shmo.com', username: 'Joe Two', password: 'longenough' };

test.describe('Create Account', () => {
  test('a new account lands on Log In with its email filled in, and the password is stored hashed', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/register$/);
    const create = page.getByRole('button', { name: 'Create Account' });
    await expect(create).toBeDisabled();

    await page.getByLabel('Email').fill(NEW.email);
    await page.getByLabel('User name').fill(NEW.username);
    await page.getByLabel('Password', { exact: true }).fill(NEW.password);
    await page.getByLabel('Confirm password').fill(NEW.password);
    await expect(create).toBeEnabled();
    await create.click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByLabel('Email')).toHaveValue(NEW.email);
    const [row] = await sql<{ password_hash: string }>('SELECT password_hash FROM users WHERE email = $1', [NEW.email]);
    expect(row.password_hash).toMatch(/^\$2[aby]\$\d{2}\$.{53}$/); // bcrypt
    expect(row.password_hash).not.toContain(NEW.password);

    await page.getByLabel('Password', { exact: true }).fill(NEW.password);
    await page.getByRole('button', { name: 'Log In', exact: true }).click();
    await expect(page).toHaveURL(/\/portfolio$/);
  });

  test('a taken email is reported at the email field', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Email').fill(JOE.email);
    await page.getByLabel('User name').fill('Someone');
    await page.getByLabel('Password', { exact: true }).fill(NEW.password);
    await page.getByLabel('Confirm password').fill(NEW.password);
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('An account with this email already exists.')).toBeVisible();
    await expect(page).toHaveURL(/\/register$/);
  });

  test('a short password, a mismatched confirmation or a blank name keep Create Account disabled', async ({ page }) => {
    await page.goto('/register');
    const create = page.getByRole('button', { name: 'Create Account' });
    await page.getByLabel('Email').fill(NEW.email);
    await page.getByLabel('User name').fill(NEW.username);
    await page.getByLabel('Password', { exact: true }).fill('short');
    await page.getByLabel('Confirm password').fill('short');
    await expect(page.getByText('A password must be at least 8 characters long.')).toBeVisible();
    await expect(create).toBeDisabled();

    await page.getByLabel('Password', { exact: true }).fill(NEW.password);
    await page.getByLabel('Confirm password').fill(NEW.password + 'x');
    await expect(page.getByText('The passwords do not match.')).toBeVisible();
    await expect(create).toBeDisabled();

    await page.getByLabel('Confirm password').fill(NEW.password);
    await page.getByLabel('User name').fill('   ');
    await expect(create).toBeDisabled();
    await page.getByLabel('User name').fill(NEW.username);
    await expect(create).toBeEnabled();
  });

  test('an avatar of 1 MB or more, or a GIF, is refused', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Email').fill(NEW.email);
    await page.getByLabel('User name').fill(NEW.username);
    await page.getByLabel('Password', { exact: true }).fill(NEW.password);
    await page.getByLabel('Confirm password').fill(NEW.password);
    const create = page.getByRole('button', { name: 'Create Account' });
    const avatar = page.getByLabel('Avatar (PNG, JPEG or WebP, under 1 MB)');

    await avatar.setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(1.5 * 1024 * 1024) });
    await expect(page.getByText('Avatar must be under 1 MB.')).toBeVisible();
    await expect(create).toBeDisabled();

    await avatar.setInputFiles({ name: 'cat.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') });
    await expect(page.getByText('Avatar must be a PNG, JPEG or WebP image.')).toBeVisible();
    await expect(create).toBeDisabled();

    // The server refuses it too, whatever the browser allows.
    const res = await page.request.post('/api/auth/register', {
      multipart: {
        email: NEW.email, username: NEW.username, password: NEW.password, confirmPassword: NEW.password,
        avatar: { name: 'cat.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') },
      },
    });
    expect(res.status()).toBe(400);
    expect(await sql('SELECT 1 FROM users WHERE email = $1', [NEW.email])).toHaveLength(0);
  });
});

test.describe('Log In', () => {
  test('the right password opens the Portfolio', async ({ page }) => {
    await loginWithForm(page, JOE);
    await expect(page.getByRole('heading', { name: 'My Portfolio' })).toBeVisible();
  });

  test('a wrong password and an unknown email get the same message', async ({ page }) => {
    const attempt = async (email: string, password: string) => {
      await page.goto('/login');
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Log In', exact: true }).click();
      const alert = page.getByRole('alert');
      await expect(alert).toBeVisible();
      return alert.innerText();
    };
    const wrongPassword = await attempt(JOE.email, 'not-his-password');
    const unknownEmail = await attempt('nobody@nowhere.com', 'whatever1');
    expect(wrongPassword).toBe('Incorrect email or password.');
    expect(unknownEmail).toBe(wrongPassword);
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('Log Out', () => {
  test('returns to Welcome, and Back does not show the Portfolio', async ({ page }) => {
    await loginWithForm(page, JOE);
    await page.getByRole('button', { name: `Account menu for ${JOE.username}` }).click();
    await page.getByRole('menuitem', { name: 'Log Out' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('link', { name: 'Continue as Guest' })).toBeVisible();
    await page.goBack();
    await expect(page).not.toHaveURL(/\/portfolio$/);
    await expect(page.getByRole('heading', { name: 'My Portfolio' })).toHaveCount(0);
  });

  test('Log Out is in the account menu on every screen', async ({ page }) => {
    await loginWithForm(page, JOE);
    for (const path of ['/markets', '/stocks/AAPL', '/trending', '/lists', '/investors', '/portfolio', '/account']) {
      await page.goto(path);
      await page.getByRole('button', { name: `Account menu for ${JOE.username}` }).click();
      await expect(page.getByRole('menuitem', { name: 'Log Out' }), path).toBeVisible();
      await page.keyboard.press('Escape');
    }
  });
});
