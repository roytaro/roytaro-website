#!/usr/bin/env python3
"""Email the owner on failed checks, with a GitHub issue fallback. No secrets in reports."""
import hashlib,json,os,smtplib,ssl,sys,urllib.request,urllib.error
from email.message import EmailMessage
from pathlib import Path
repo=os.environ["GITHUB_REPOSITORY"];token=os.environ.get("GH_TOKEN","")
kind=os.environ.get("CHECK_KIND","Site health")
recipient="roytaro.art@gmail.com"
report=Path(sys.argv[1])
body=report.read_text(encoding="utf-8",errors="replace") if report.exists() else kind+" failed before a report could be generated."
# Metrics and run IDs are excluded from the deduplication fingerprint.
stable=body.split("## Metrics",1)[0]
digest=hashlib.sha256(stable.encode()).hexdigest()
run=f"https://github.com/{repo}/actions/runs/{os.environ.get('GITHUB_RUN_ID','')}"
title=f"[Automated] {kind}: action required"
def api(path,method="GET",payload=None):
    req=urllib.request.Request("https://api.github.com/repos/"+repo+path,method=method,headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.github+json","Content-Type":"application/json","User-Agent":"RoyTaroSiteHealth"},data=json.dumps(payload).encode() if payload is not None else None)
    with urllib.request.urlopen(req,timeout=20) as response:return json.load(response)
def get_issue():
    if not token:return None
    issues=api("/issues?state=open&per_page=100")
    return next((x for x in issues if x.get("title")==title and "pull_request" not in x and x.get("user",{}).get("login")=="github-actions[bot]"),None)
def main():
    issue=None
    try:issue=get_issue()
    except Exception as exc:print("Issue lookup unavailable:",type(exc).__name__)
    if os.environ.get("CHECK_OK")=="1":
        if issue:
            try:api("/issues/"+str(issue["number"]),"PATCH",{"state":"closed","state_reason":"completed"})
            except Exception as exc:print("Issue close unavailable:",type(exc).__name__)
        return
    password=os.environ.get("HEALTH_SMTP_PASSWORD","")
    marker="<!-- health:"+digest+" -->";sent_marker="<!-- email-sent:"+digest+" -->"
    prev=(issue or {}).get("body") or ""
    sent=sent_marker in prev
    if password and not sent:
        try:
            mail=EmailMessage();mail["From"]=recipient;mail["To"]=recipient;mail["Subject"]="Roy Taro website | "+kind+" — problem detected"
            mail.set_content(body[:40000]+"\n\n"+run)
            with smtplib.SMTP_SSL("smtp.gmail.com",465,context=ssl.create_default_context(),timeout=25) as smtp:
                smtp.login(recipient,password);smtp.send_message(mail)
            sent=True;print("Email sent to configured owner address.")
        except Exception as exc:print("Email delivery failed:",type(exc).__name__)
    elif not password:print("Direct email is not configured. GitHub issue/Actions notification will be used.")
    if token:
        message=marker+"\n"+(sent_marker+"\n" if sent else "")+stable[:45000]+"\n\n[Workflow run]("+run+")"
        try:
            if issue:
                if marker not in prev or (sent and sent_marker not in prev):api("/issues/"+str(issue["number"]),"PATCH",{"body":message})
            else:api("/issues","POST",{"title":title,"body":message,"assignees":[repo.split("/")[0]]})
        except Exception as exc:print("Issue notification unavailable:",type(exc).__name__)
    if not sent:print("::warning::Direct email not verified; configure HEALTH_SMTP_PASSWORD or GitHub failed-workflow email notifications.")
if __name__=="__main__":main()
