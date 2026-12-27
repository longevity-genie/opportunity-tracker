-- Why the team turned a call down (passed or excluded it), in words, so later searches can learn from it.
ALTER TABLE tracking ADD COLUMN declined_reason TEXT;
