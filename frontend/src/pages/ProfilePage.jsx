export default function ProfilePage({ user, logout, pending }) {
  return <section className="panel dashboard-card profile">
    <h1 tabIndex={-1}>My Profile</h1>
    <dl>
      <div><dt>Full name</dt><dd>{user.full_name}</dd></div>
      <div><dt>Email address</dt><dd>{user.email}</dd></div>
      <div><dt>Account status</dt><dd>Signed in · Email ownership unverified</dd></div>
    </dl>
    <button type="button" onClick={logout} disabled={pending}>{pending ? 'Signing out…' : 'Logout'}</button>
  </section>
}
