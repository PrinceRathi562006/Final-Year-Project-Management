import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { KeyRound, Save, ShieldCheck, UserRound } from "lucide-react";
import { changePassword, updateProfile } from "../../store/slices/authSlice";
import "./ProfilePage.css";

export default function ProfilePage() {
  const dispatch = useDispatch();
  const user = useSelector((state) => state.auth?.authUser);
  const [profile, setProfile] = useState({ name: "", email: "" });
  const [password, setPassword] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [passwordError, setPasswordError] = useState("");

  useEffect(() => setProfile({ name: user?.name || "", email: user?.email || "" }), [user?.name, user?.email]);

  const saveProfile = async (event) => {
    event.preventDefault(); setProfileError(""); setSavingProfile(true);
    try { await dispatch(updateProfile(profile)).unwrap(); }
    catch (error) { setProfileError(typeof error === "string" ? error : "Your profile could not be saved."); }
    finally { setSavingProfile(false); }
  };
  const savePassword = async (event) => {
    event.preventDefault(); setPasswordError(""); setSavingPassword(true);
    try { await dispatch(changePassword(password)).unwrap(); setPassword({ currentPassword: "", newPassword: "", confirmPassword: "" }); }
    catch (error) { setPasswordError(typeof error === "string" ? error : "Your password could not be changed."); }
    finally { setSavingPassword(false); }
  };

  return <main className="student-profile"><div className="student-profile__inner"><header className="student-profile__masthead"><span><UserRound size={15} /> STUDENT FIELDNOTES <i /> ACCOUNT</span><small>YOUR WORKSPACE / PROFILE</small></header><section className="student-profile__intro"><span>YOUR ACCOUNT, KEPT CURRENT</span><h1>Profile <em>& security.</em></h1><p>Update the details attached to your project workspace and keep your sign-in credentials secure.</p></section>
    <div className="student-profile__grid"><form className="student-profile__card" onSubmit={saveProfile}><header><span><UserRound size={17} /></span><div><small>PERSONAL DETAILS</small><h2>Profile information</h2></div></header><label>Full name<input required maxLength={50} autoComplete="name" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} /></label><label>Email address<input required type="email" autoComplete="email" value={profile.email} onChange={(event) => setProfile({ ...profile, email: event.target.value })} /></label><div className="student-profile__readonly"><span>ROLL NUMBER</span><strong>{user?.rollNo || "Not assigned"}</strong></div><div className="student-profile__readonly"><span>ROLE</span><strong>{user?.role || "Student"}</strong></div>{profileError && <p className="student-profile__error" role="alert">{profileError}</p>}<button className="student-profile__submit" type="submit" disabled={savingProfile}>{savingProfile ? "Saving…" : <><Save size={15} /> Save profile</>}</button></form>
      <form className="student-profile__card" onSubmit={savePassword}><header><span><KeyRound size={17} /></span><div><small>ACCOUNT SECURITY</small><h2>Change password</h2></div></header><label>Current password<input required type="password" autoComplete="current-password" value={password.currentPassword} onChange={(event) => setPassword({ ...password, currentPassword: event.target.value })} /></label><label>New password<input required type="password" minLength={8} autoComplete="new-password" value={password.newPassword} onChange={(event) => setPassword({ ...password, newPassword: event.target.value })} /><small>Use at least 8 characters.</small></label><label>Confirm new password<input required type="password" minLength={8} autoComplete="new-password" value={password.confirmPassword} onChange={(event) => setPassword({ ...password, confirmPassword: event.target.value })} /></label>{passwordError && <p className="student-profile__error" role="alert">{passwordError}</p>}<button className="student-profile__submit" type="submit" disabled={savingPassword}>{savingPassword ? "Updating…" : <><ShieldCheck size={15} /> Update password</>}</button></form></div>
    <footer className="student-profile__footer"><span>PROJECT HUB <i /> STUDENT FIELDNOTES</span><span>Your account protects your project work.</span></footer></div></main>;
}
