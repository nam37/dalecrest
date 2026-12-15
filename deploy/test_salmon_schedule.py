import contextlib, io, json, subprocess, tempfile, unittest
from unittest.mock import patch
from datetime import datetime, timezone
from pathlib import Path
import salmon_schedule as s

class TestSchedule(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        s.STATE=Path(temp.name)
        s.HISTORY=s.STATE/'history'
        s.HISTORY.write_text('{"id":"prior","status":"verified"}\n')
        self.minute=158399
        self.now=s.START
        self.mode='day-night'
        self.calls=[]
        self.present=True
        self.error=False
        for p in [patch.object(s.time,'time',side_effect=lambda:self.now),
                  patch.object(s.subprocess,'check_output',side_effect=self.read),
                  patch.object(s.subprocess,'run',side_effect=self.apply),
                  contextlib.redirect_stdout(io.StringIO())]:
            p.__enter__(); self.addCleanup(p.__exit__,None,None,None)
    def read(self,cmd,timeout):
        self.assertEqual(cmd, s.HELPER+['status'])
        c=dict(minute=self.minute,mode=self.mode)
        if self.present and self.minute<s.CLOSE:
            c.update(festival={'title':s.TITLE,'windows':{'real-time':{'end':(self.now+(s.CLOSE-self.minute)*60)*1000}}})
        return json.dumps(dict(clock=c))
    def apply(self,cmd,check):
        self.assertTrue(check)
        self.assertEqual(cmd[:-2],s.HELPER)
        self.assertEqual(cmd[-1],self.mode)
        self.assertIn(cmd[-2:], [['real-time','day-night'],['day-night','real-time']])
        if self.error: raise subprocess.CalledProcessError(1,cmd)
        self.mode=cmd[-2]
        self.calls.append((self.minute,self.mode))
    def test_exact_start_and_never_early(self):
        self.assertEqual(datetime.fromtimestamp(s.START,timezone.utc).isoformat(),'2026-12-16T04:50:00+00:00')
        self.now=s.START-0.1
        self.assertIsNone(s.step()); self.assertFalse(self.calls)
        self.now=s.START
        self.assertEqual(s.step(),0); self.assertEqual(s.step(),600)
        self.assertEqual(self.calls,[(158399,'real-time')])
    def test_full_festival_and_one_return(self):
        s.step()
        for self.minute in range(158399,159600):
            self.assertTrue(0<s.step()<=600)
            self.assertEqual(self.mode,'real-time')
            self.now+=60
        self.minute=159600
        self.assertIsNone(s.step());self.assertIsNone(s.step())
        self.assertEqual(self.calls,[(158399,'real-time'),(159600,'day-night')])
    def test_late_finish_no_early_return(self):
        s.step();self.minute=s.CLOSE-1;self.now+=30*3600
        self.assertEqual(s.step(),60); self.assertEqual(self.mode,'real-time')
        self.minute+=1;self.assertIsNone(s.step());self.assertEqual(self.mode,'day-night')
    def test_recover_during_start_or_restoration(self):
        s.save('progress','starting',self.minute,'prior')
        self.mode='real-time'
        self.assertTrue(s.step()>0);self.assertFalse(self.calls)
        self.minute=s.CLOSE+10
        s.save('progress','restoring',self.minute,'prior')
        self.mode='day-night'
        self.assertIsNone(s.step());self.assertFalse(self.calls)
    def test_catch_up_if_boot_during_festival(self):
        self.minute=159303;self.now+=16*3600
        s.step();self.assertEqual(self.mode,'real-time')
        self.minute=159603;self.now+=7*3600
        s.step();self.assertEqual(self.mode,'day-night')
    def test_do_not_start_if_closed(self):
        self.minute=s.CLOSE
        self.assertIsNone(s.step()); self.assertFalse(self.calls)
    def test_no_festival(self):
        self.present=False
        self.assertIsNone(s.step()); self.assertFalse(self.calls)
    def test_manual_start_change(self):
        self.mode='1x'
        s.step(); self.assertFalse(self.calls)
    def test_manual_override(self):
        s.step();self.mode='2x'
        s.step();self.minute=s.CLOSE;s.step();self.assertEqual(self.mode,'2x')
    def test_manual_clock_return_to_real_time_is_respected(self):
        s.step()
        with s.HISTORY.open('a') as f:f.write('{"id":"new","status":"verified"}\n')
        self.minute=s.CLOSE
        self.assertIsNone(s.step());self.assertEqual(self.mode,'real-time')
    def test_retries_and_no_repeat_after_finish(self):
        self.error=True
        with self.assertRaises(subprocess.CalledProcessError): s.step()
        self.error=False
        s.step()
        self.assertEqual(self.mode,'real-time')
        self.minute=s.CLOSE
        self.error=True
        with self.assertRaises(subprocess.CalledProcessError): s.step()
        self.error=False
        s.step();self.minute-=1;s.step()
        self.assertEqual(self.calls,[(158399,'real-time'),(159600,'day-night')])
    def test_status_temporarily_missing(self):
        s.step(); self.minute=s.CLOSE
        with patch.object(s.subprocess,'check_output',side_effect=subprocess.TimeoutExpired('status',30)):
            with self.assertRaises(subprocess.TimeoutExpired): s.step()
        self.assertEqual(self.mode,'real-time')
        self.assertIsNone(s.step())
        self.assertEqual(self.mode,'day-night')

if __name__=='__main__':unittest.main(verbosity=2)
